import "server-only";
import { and, count, desc, eq, gte, inArray, isNull, lte, notInArray } from "drizzle-orm";
import { isDone, PART_ANSWER_LABEL, STATUS_LABEL, VISIT_STATUSES, type VisitStatus } from "@/lib/domain";
import { lineTotal, visitTotals } from "@/lib/money";
import type { VisitInput } from "@/lib/schemas";
import { normalize } from "@/lib/text";
import { getDb, tx } from "../db/client";
import {
  customers, laborItems, maintenanceVisits as visits, partInstallations, spareParts, suppliers, vehicleMileageHistory as mileage, vehicles, visitExpenses, visitSpareParts,
} from "../db/schema";
import { AppError, notFound } from "../errors";
import { log, matches, offset, PAGE_SIZE, paged } from "./common";
import { changed, changedLines, day, egp, km, months, type Change } from "./changes";
import { lastCheck, moveChecks, recordChecks, syncInstallations, toggleChecks, vehicleInstallations } from "./installations";
import { findOrCreateSupplier, supplierKey } from "./suppliers";
import { checkMileage, getVehicle, recomputeMileage, vehicleTitle } from "./vehicles";

const live = isNull(visits.deletedAt);

export interface VisitFilter { q?: string; page?: number; status?: string; from?: string; to?: string; size?: number }
export function listVisits({ q, page = 1, status, from, to, size = PAGE_SIZE }: VisitFilter) {
  const db = getDb();
  const statuses: VisitStatus[] | null =
    status === "active" ? ["pending", "in_progress", "waiting_parts"] : VISIT_STATUSES.includes(status as VisitStatus) ? [status as VisitStatus] : null;
  const where = and(
    live, matches(q, vehicles.searchText, customers.searchText),
    statuses ? inArray(visits.status, statuses) : undefined,
    from ? gte(visits.visitDate, from) : undefined, to ? lte(visits.visitDate, to) : undefined,
  );
  const base = db
    .select({
      id: visits.id, visitDate: visits.visitDate, status: visits.status, complaint: visits.complaint, mileage: visits.mileage, total: visits.total,
      vehicleId: vehicles.id, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, plate: vehicles.plate, color: vehicles.color, customer: customers.name, phone: customers.phone,
    })
    .from(visits).innerJoin(vehicles, eq(vehicles.id, visits.vehicleId)).innerJoin(customers, eq(customers.id, visits.customerId));
  const rows = base.where(where).orderBy(desc(visits.visitDate), desc(visits.id)).limit(size).offset(offset(page)).all();
  const total = db.select({ n: count() }).from(visits).innerJoin(vehicles, eq(vehicles.id, visits.vehicleId)).innerJoin(customers, eq(customers.id, visits.customerId)).where(where).get()!.n;
  return paged(rows, total, page);
}

/** How many cars stand at each stage, for the whole workshop. */
export function visitCounts() {
  const rows = getDb().select({ status: visits.status, n: count() }).from(visits).where(live).groupBy(visits.status).all();
  return Object.fromEntries(VISIT_STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0])) as Record<VisitStatus, number>;
}

export function getVisit(id: number) {
  const db = getDb();
  const visit = db.select().from(visits).where(and(eq(visits.id, id), live)).get();
  if (!visit) throw notFound("الزيارة");
  return {
    ...visit,
    vehicle: db.select().from(vehicles).where(eq(vehicles.id, visit.vehicleId)).get()!,
    customer: db.select().from(customers).where(eq(customers.id, visit.customerId)).get()!,
    parts: db.select({ id: visitSpareParts.id, partId: visitSpareParts.partId, supplierId: visitSpareParts.supplierId, supplier: suppliers.name, name: visitSpareParts.name, quantity: visitSpareParts.quantity, unitPrice: visitSpareParts.unitPrice, unitCost: visitSpareParts.unitCost, lineTotal: visitSpareParts.lineTotal, lifespanKm: visitSpareParts.lifespanKm, lifespanMonths: visitSpareParts.lifespanMonths })
      .from(visitSpareParts).leftJoin(suppliers, eq(suppliers.id, visitSpareParts.supplierId)).where(eq(visitSpareParts.visitId, id)).orderBy(visitSpareParts.id).all(),
    labor: db.select().from(laborItems).where(eq(laborItems.visitId, id)).orderBy(laborItems.id).all(),
    expenses: db.select().from(visitExpenses).where(eq(visitExpenses.visitId, id)).orderBy(visitExpenses.id).all(),
  };
}
export type VisitDetail = ReturnType<typeof getVisit>;

const FIELDS = {
  visitDate: ["تاريخ الزيارة", day] as [string, typeof day], mileage: ["العداد", km] as [string, typeof km], complaint: "الشكوى", diagnosis: "التشخيص", repair: "الأعمال المنفّذة", technicianNotes: "ملاحظات الفني",
  status: ["الحالة", (s: VisitStatus) => STATUS_LABEL[s]] as [string, (s: VisitStatus) => string],
};
function visitChanges(before: VisitDetail | null, after: VisitDetail): Change[] {
  const part = (p: VisitDetail["parts"][number]) => [`${p.name} × ${p.quantity}`, p.supplier && `من ${p.supplier}`, `بيع ${egp(p.unitPrice)}`, `شراء ${egp(p.unitCost)}`, p.lifespanKm && `عمر ${km(p.lifespanKm)}`, p.lifespanMonths && `عمر ${months(p.lifespanMonths)}`].filter(Boolean).join("، ");
  const cost = (c: { description: string; amount: number }) => `${c.description}، ${egp(c.amount)}`;
  const old = new Map(before?.parts.map((p) => [p.id, part(p)]));
  const now = new Map(after.parts.map((p) => [p.id, part(p)]));
  return [
    ...changed(FIELDS, before, after),
    ...[...new Set([...old.keys(), ...now.keys()])].map((id) => ({ label: "قطعة", from: old.get(id) ?? null, to: now.get(id) ?? null })).filter((c) => c.from !== c.to),
    ...changedLines("مصنعية", before?.labor.map(cost) ?? [], after.labor.map(cost)), ...changedLines("مصروف", before?.expenses.map(cost) ?? [], after.expenses.map(cost)),
  ];
}

/** Older lines may have no supplier; only the form insists on one. */
type VisitSave = Omit<VisitInput, "parts"> & { parts: (Omit<VisitInput["parts"][number], "supplierName"> & { supplierName: string | null })[] };

export function saveVisit(id: number | null, input: VisitSave, userId: number) {
  return tx(() => {
    const db = getDb();
    const { parts, labor, expenses, confirmMileage, checks, ...head } = input;
    const vehicle = getVehicle(head.vehicleId);
    const old = id === null ? null : db.select().from(visits).where(and(eq(visits.id, id), live)).get();
    if (id !== null && !old) throw notFound("الزيارة");
    const before = old ? getVisit(old.id) : null;
    if (old && old.vehicleId !== head.vehicleId) throw new AppError(422, "VEHICLE_LOCKED", "لا يمكن نقل الزيارة إلى سيارة أخرى");
    if (!confirmMileage && (!old || old.mileage !== head.mileage || old.visitDate !== head.visitDate)) checkMileage(vehicle.id, head.visitDate, head.mileage, id ?? undefined);

    const values = { ...head, ...visitTotals(input) };
    const visit = old
      ? db.update(visits).set(values).where(eq(visits.id, old.id)).returning().get()
      // The owner at the time of the visit, so history survives the car being sold.
      : db.insert(visits).values({ ...values, customerId: vehicle.customerId, createdBy: userId }).returning().get();

    const known = new Map(db.select({ id: visitSpareParts.id, supplierId: suppliers.id, key: suppliers.nameKey }).from(visitSpareParts).leftJoin(suppliers, eq(suppliers.id, visitSpareParts.supplierId)).where(eq(visitSpareParts.visitId, visit.id)).all().map((r) => [r.id, r]));
    const kept: number[] = [];
    for (const { id: lineId, supplierName, ...p } of parts) {
      if (p.partId && !db.select({ id: spareParts.id }).from(spareParts).where(eq(spareParts.id, p.partId)).get()) throw notFound("القطعة");
      const before = lineId ? known.get(lineId) : undefined;
      // An untouched line keeps its supplier even if that supplier was deleted since.
      const supplierId = !supplierName ? null : before?.key === supplierKey(supplierName) ? before.supplierId : findOrCreateSupplier(supplierName, userId).id;
      const line = { ...p, supplierId, visitId: visit.id, lineTotal: lineTotal(p.quantity, p.unitPrice) };
      if (lineId && known.has(lineId)) {
        db.update(visitSpareParts).set(line).where(eq(visitSpareParts.id, lineId)).run();
        kept.push(lineId);
      } else kept.push(db.insert(visitSpareParts).values(line).returning().get().id);
    }
    db.delete(visitSpareParts).where(and(eq(visitSpareParts.visitId, visit.id), kept.length ? notInArray(visitSpareParts.id, kept) : undefined)).run();
    db.delete(laborItems).where(eq(laborItems.visitId, visit.id)).run();
    if (labor.length) db.insert(laborItems).values(labor.map((l) => ({ ...l, visitId: visit.id }))).run();
    db.delete(visitExpenses).where(eq(visitExpenses.visitId, visit.id)).run();
    if (expenses.length) db.insert(visitExpenses).values(expenses.map((e) => ({ ...e, visitId: visit.id }))).run();

    recordVisitMileage(visit);
    if (old && (old.visitDate !== visit.visitDate || old.mileage !== visit.mileage)) moveChecks(visit);
    recordChecks(visit, checks);
    syncInstallations(visit.id);
    log(userId, old ? "update" : "create", "visit", visit.id, `${old ? "تعديل زيارة" : "زيارة جديدة"}: ${vehicleTitle(vehicle)}`, [
      ...visitChanges(before, getVisit(visit.id)),
      ...checks.map((c) => ({ label: db.select({ n: partInstallations.partName }).from(partInstallations).where(eq(partInstallations.id, c.installationId)).get()!.n, from: null, to: PART_ANSWER_LABEL[c.answer] })),
    ]);
    return visit;
  });
}

function recordVisitMileage(v: typeof visits.$inferSelect) {
  const row = { vehicleId: v.vehicleId, visitId: v.id, mileage: v.mileage, recordedAt: v.visitDate, source: "visit" as const };
  getDb().insert(mileage).values(row).onConflictDoUpdate({ target: mileage.visitId, set: row }).run();
  recomputeMileage(v.vehicleId);
}

export function setVisitStatus(id: number, status: VisitStatus, userId: number) {
  return tx(() => {
    const old = getDb().select().from(visits).where(and(eq(visits.id, id), live)).get();
    const v = getDb().update(visits).set({ status }).where(and(eq(visits.id, id), live)).returning().get();
    if (!v) throw notFound("الزيارة");
    syncInstallations(id);
    log(userId, "status", "visit", id, `زيارة ${vehicleTitle(getDb().select().from(vehicles).where(eq(vehicles.id, v.vehicleId)).get()!)}: ${STATUS_LABEL[status]}`, changed(FIELDS, old!, v));
    return v;
  });
}

export function deleteVisit(id: number, userId: number) {
  return tx(() => {
    const db = getDb();
    const v = db.update(visits).set({ deletedAt: new Date().toISOString() }).where(and(eq(visits.id, id), live)).returning().get();
    if (!v) throw notFound("الزيارة");
    db.delete(mileage).where(eq(mileage.visitId, id)).run();
    recomputeMileage(v.vehicleId);
    toggleChecks(id, false);
    syncInstallations(id);
    log(userId, "delete", "visit", id, `حذف زيارة ${vehicleTitle(getDb().select().from(vehicles).where(eq(vehicles.id, v.vehicleId)).get()!)} بتاريخ ${day(v.visitDate)}`);
  });
}

export function restoreVisit(id: number) {
  const v = getDb().update(visits).set({ deletedAt: null }).where(eq(visits.id, id)).returning().get();
  if (!v) throw notFound("الزيارة");
  recordVisitMileage(v);
  toggleChecks(id, true);
  syncInstallations(id);
}

export function lastVisitOf(vehicleId: number) {
  const r = getDb().select({ id: visits.id }).from(visits).where(and(eq(visits.vehicleId, vehicleId), live)).orderBy(desc(visits.visitDate), desc(visits.id)).limit(1).get();
  return r ? getVisit(r.id) : null;
}

/** Visits that can still receive labor or parts. */
export function openVisits() {
  return listVisits({ status: "active", size: 200 }).rows;
}

/** Adds one labor line to an existing visit (used by the confirmed voice flow). */
export function addLabor(id: number, line: { description: string; amount: number }, userId: number) {
  return tx(() => {
    const v = getVisit(id);
    if (isDone(v.status)) throw new AppError(409, "VISIT_CLOSED", "اكتملت الزيارة. افتحها للتعديل إذا أردت إضافة مصنعية.");
    const { vehicleId, visitDate, mileage: km, complaint, diagnosis, repair, technicianNotes, status } = v;
    return saveVisit(id, {
      vehicleId, visitDate, mileage: km, complaint, diagnosis, repair, technicianNotes, status, confirmMileage: true, checks: [],
      parts: v.parts.map(({ supplier, supplierId: _s, lineTotal: _l, ...p }) => ({ ...p, supplierName: supplier })),
      labor: [...v.labor.map((l) => ({ description: l.description, amount: l.amount })), line],
      expenses: v.expenses.map((e) => ({ description: e.description, amount: e.amount })),
    }, userId);
  });
}

/** What to go over with the customer before writing a new complaint. */
export function vehicleReview(vehicleId: number) {
  const db = getDb();
  getVehicle(vehicleId);
  const past = db.select({ id: visits.id, visitDate: visits.visitDate, mileage: visits.mileage, complaint: visits.complaint, diagnosis: visits.diagnosis, repair: visits.repair, status: visits.status })
    .from(visits).where(and(eq(visits.vehicleId, vehicleId), live)).orderBy(desc(visits.visitDate), desc(visits.id)).limit(50).all();
  const ids = past.map((v) => v.id);
  const parts = ids.length
    ? db.select({ visitId: visitSpareParts.visitId, name: visitSpareParts.name, unitCost: visitSpareParts.unitCost, supplier: suppliers.name })
        .from(visitSpareParts).leftJoin(suppliers, eq(suppliers.id, visitSpareParts.supplierId)).where(inArray(visitSpareParts.visitId, ids)).all()
    : [];
  return {
    visits: past.map((v) => ({ ...v, parts: parts.filter((p) => p.visitId === v.id) })),
    installed: vehicleInstallations(vehicleId).filter((i) => i.active).map((i) => ({
      id: i.id, visitId: i.visitId, partName: i.partName, supplier: i.supplier, unitCost: i.unitCost, installedAt: i.installedAt, installedMileage: i.installedMileage,
      lifespanKm: i.lifespanKm, lifespanMonths: i.lifespanMonths, lastCheck: lastCheck(i.id),
    })),
  };
}
export type VehicleReview = ReturnType<typeof vehicleReview>;

/** Parts this workshop already put on cars of the same make and model, newest first, one row per part and supplier. */
export function fittedOnSameModel(vehicleId: number, q: string, exceptVisitId?: number, limit = 6) {
  const db = getDb();
  const car = getVehicle(vehicleId);
  const words = normalize(q).split(" ").filter(Boolean);
  const same = (v: { brand: string; model: string }) => normalize(v.brand) === normalize(car.brand) && normalize(v.model) === normalize(car.model);
  const ids = db.select({ id: vehicles.id, brand: vehicles.brand, model: vehicles.model }).from(vehicles).where(isNull(vehicles.deletedAt)).all().filter(same).map((v) => v.id);
  const rows = db
    .select({
      id: visitSpareParts.id, partId: spareParts.id, name: visitSpareParts.name, supplierId: suppliers.id, supplier: suppliers.name, unitPrice: visitSpareParts.unitPrice, unitCost: visitSpareParts.unitCost,
      lifespanKm: visitSpareParts.lifespanKm, lifespanMonths: visitSpareParts.lifespanMonths, visitId: visits.id, visitDate: visits.visitDate, status: visits.status,
      vehicleId: vehicles.id, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, plate: vehicles.plate, outcome: partInstallations.outcome,
    })
    .from(visitSpareParts).innerJoin(visits, eq(visits.id, visitSpareParts.visitId)).innerJoin(vehicles, eq(vehicles.id, visits.vehicleId))
    .leftJoin(suppliers, eq(suppliers.id, visitSpareParts.supplierId)).leftJoin(partInstallations, eq(partInstallations.visitPartId, visitSpareParts.id))
    .leftJoin(spareParts, and(eq(spareParts.id, visitSpareParts.partId), isNull(spareParts.deletedAt)))
    .where(and(live, inArray(visits.vehicleId, ids))).orderBy(desc(visits.visitDate), desc(visitSpareParts.id)).all()
    .filter((r) => r.visitId !== exceptVisitId && words.every((w) => normalize(r.name).includes(w)));
  const groups = new Map<string, { latest: (typeof rows)[number]; times: number; failed: number }>();
  for (const r of rows) {
    const key = `${normalize(r.name)}|${r.supplierId ?? ""}`;
    const g = groups.get(key) ?? { latest: r, times: 0, failed: 0 };
    g.times++;
    if (r.outcome === "failed") g.failed++;
    groups.set(key, g);
  }
  return [...groups.values()].slice(0, limit).map(({ latest: { status, outcome: _o, ...r }, times, failed }) => ({ ...r, done: isDone(status), sameCar: r.vehicleId === vehicleId, times, failed }));
}
export type FittedPart = ReturnType<typeof fittedOnSameModel>[number];
