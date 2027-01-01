import "server-only";
import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { today } from "@/lib/dates";
import { isDone, type PartAnswer } from "@/lib/domain";
import { lifespan } from "@/lib/lifespan";
import type { InstallationInput } from "@/lib/schemas";
import { normalize } from "@/lib/text";
import { getDb, tx } from "../db/client";
import { customers, maintenanceVisits, partChecks, partInstallations as inst, spareParts, suppliers, vehicles, visitSpareParts } from "../db/schema";
import { AppError, notFound } from "../errors";
import { getSettings, log } from "./common";
import { changed, day, km, LIFE } from "./changes";

/** Parts count as installed only once the work is finished. Safe to call after any visit change. */
export function syncInstallations(visitId: number) {
  const db = getDb();
  const visit = db.select().from(maintenanceVisits).where(eq(maintenanceVisits.id, visitId)).get()!;
  // A reopened or deleted visit keeps its rows, hidden by fittings(), so answers given about those parts later are not lost.
  // A line removed from the visit takes its row with it (foreign key).
  if (visit.deletedAt || !isDone(visit.status)) return;
  const lines = db.select().from(visitSpareParts).where(eq(visitSpareParts.visitId, visitId)).all();
  for (const l of lines) {
    const values = {
      vehicleId: visit.vehicleId, visitId, visitPartId: l.id, partId: l.partId, partName: l.name, nameKey: normalize(l.name),
      installedAt: visit.visitDate, installedMileage: visit.mileage, lifespanKm: l.lifespanKm, lifespanMonths: l.lifespanMonths,
    };
    db.insert(inst).values(values).onConflictDoUpdate({ target: inst.visitPartId, set: values }).run();
  }
}

/** Every fitted part with its car, supplier, expected life, and the later fitting that took its place. */
export function fittings() {
  const kinds = new Map(getDb().select({ id: spareParts.id, name: spareParts.name }).from(spareParts).all().map((p) => [p.id, normalize(p.name)]));
  const s = getSettings();
  const now = today();
  const rows = getDb()
    .select({ i: inst, v: vehicles, customer: customers.name, phone: customers.phone, supplierId: suppliers.id, supplier: suppliers.name, unitCost: visitSpareParts.unitCost })
    .from(inst).innerJoin(vehicles, eq(vehicles.id, inst.vehicleId)).innerJoin(customers, eq(customers.id, vehicles.customerId))
    .leftJoin(visitSpareParts, eq(visitSpareParts.id, inst.visitPartId)).leftJoin(suppliers, eq(suppliers.id, visitSpareParts.supplierId))
    .leftJoin(maintenanceVisits, eq(maintenanceVisits.id, inst.visitId))
    .where(and(isNull(vehicles.deletedAt), or(isNull(inst.visitId), and(isNull(maintenanceVisits.deletedAt), inArray(maintenanceVisits.status, ["completed", "delivered"])))))
    .orderBy(inst.installedAt, inst.installedMileage, inst.id).all();
  const perCar = new Map<number, (typeof rows)[number]["i"][]>();
  for (const { i } of rows) perCar.set(i.vehicleId, [...(perCar.get(i.vehicleId) ?? []), i]);
  const kind = (i: (typeof rows)[number]["i"]) => (i.partId ? kinds.get(i.partId) : undefined);
  // The same part, or the same kind of part in another make, fitted at a later visit. Rows are in fitting order.
  const replacedBy = (r: (typeof rows)[number]["i"]) => {
    const car = perCar.get(r.vehicleId)!;
    return car.slice(car.indexOf(r) + 1).find((o) => (o.visitId === null || o.visitId !== r.visitId) && (o.nameKey === r.nameKey || (!!kind(r) && kind(o) === kind(r))));
  };
  return rows.map(({ i, v, customer, phone, supplierId, supplier, unitCost }) => {
    const next = replacedBy(i);
    return {
      ...i, superseded: !!next, next: next ? { at: next.installedAt, km: next.installedMileage } : null, active: !next && !i.closedAt, customer, phone, supplierId, supplier, unitCost,
      vehicle: { id: v.id, brand: v.brand, model: v.model, year: v.year, plate: v.plate, currentMileage: v.currentMileage },
      life: lifespan({ ...i, currentMileage: v.currentMileage, today: now, warnKm: s.warnKm, warnDays: s.warnDays }),
    };
  });
}
export type InstallationView = ReturnType<typeof fittings>[number];

const byUrgency = (a: InstallationView, b: InstallationView) => b.life.usedRatio - a.life.usedRatio;

export function vehicleInstallations(vehicleId: number) {
  return fittings().filter((r) => r.vehicleId === vehicleId).sort((a, b) => Number(b.active) - Number(a.active) || byUrgency(a, b));
}

/** Internal reminders for the workshop. Nothing here ever reaches a customer. */
export function reminders() {
  const order = { due: 0, soon: 1, ok: 2, untracked: 3 };
  return fittings()
    .filter((r) => r.active && (r.life.state === "due" || r.life.state === "soon"))
    .sort((a, b) => order[a.life.state] - order[b.life.state] || byUrgency(a, b));
}

export function createInstallation(input: InstallationInput, userId: number) {
  return tx(() => {
    const v = getDb().select().from(vehicles).where(and(eq(vehicles.id, input.vehicleId), isNull(vehicles.deletedAt))).get();
    if (!v) throw notFound("السيارة");
    const r = getDb().insert(inst).values({ ...input, nameKey: normalize(input.partName) }).returning().get();
    log(userId, "create", "vehicle", input.vehicleId, `متابعة عمر ${input.partName} على ${v.brand} ${v.model}`, changed({ installedAt: ["تاريخ التركيب", day], installedMileage: ["العداد عند التركيب", km], ...LIFE }, null, r));
    return r;
  });
}

export function updateInstallation(id: number, input: { lifespanKm: number | null; lifespanMonths: number | null; closed: boolean }, userId: number) {
  return tx(() => {
    const db = getDb();
    const r = db.select().from(inst).where(eq(inst.id, id)).get();
    if (!r) throw notFound("القطعة");
    const life = { lifespanKm: input.lifespanKm, lifespanMonths: input.lifespanMonths };
    // The visit line is the source the installation is rebuilt from, so keep both in step.
    if (r.visitPartId) db.update(visitSpareParts).set(life).where(eq(visitSpareParts.id, r.visitPartId)).run();
    const row = db.update(inst).set({ ...life, closedAt: input.closed ? (r.closedAt ?? new Date().toISOString()) : null, ...(!input.closed && { outcome: null, endedAt: null, endedMileage: null }) }).where(eq(inst.id, id)).returning().get()!;
    log(userId, "update", "vehicle", r.vehicleId, `تعديل متابعة ${r.partName}`, changed({ ...LIFE, closedAt: ["المتابعة", () => "متوقفة"] }, r, row));
    return row;
  });
}

/** Stores what the customer said about parts fitted earlier. Call inside the visit's transaction. */
export function recordChecks(visit: { id: number; vehicleId: number; visitDate: string; mileage: number }, checks: { installationId: number; answer: PartAnswer }[]) {
  const db = getDb();
  for (const c of checks) {
    const r = db.select().from(inst).where(and(eq(inst.id, c.installationId), eq(inst.vehicleId, visit.vehicleId))).get();
    if (!r) throw notFound("القطعة");
    if (r.closedAt) throw new AppError(409, "ALREADY_CLOSED", `سبق تسجيل استبدال ${r.partName}. حدّث الصفحة.`);
    db.insert(partChecks).values({ ...c, visitId: visit.id, checkedAt: visit.visitDate, mileage: visit.mileage }).run();
    if (c.answer !== "working")
      db.update(inst).set({ outcome: c.answer, closedAt: new Date().toISOString(), endedAt: visit.visitDate, endedMileage: visit.mileage }).where(eq(inst.id, r.id)).run();
  }
}

/** A corrected date or reading on a visit corrects every answer that was given in it. */
export function moveChecks(visit: { id: number; visitDate: string; mileage: number }) {
  const db = getDb();
  for (const c of db.select().from(partChecks).where(eq(partChecks.visitId, visit.id)).all()) {
    db.update(partChecks).set({ checkedAt: visit.visitDate, mileage: visit.mileage }).where(eq(partChecks.id, c.id)).run();
    if (c.answer !== "working") db.update(inst).set({ endedAt: visit.visitDate, endedMileage: visit.mileage }).where(endedBy(c)).run();
  }
}
/** The fitting, only while it still carries this very answer. */
const endedBy = (c: typeof partChecks.$inferSelect) => and(eq(inst.id, c.installationId), eq(inst.endedAt, c.checkedAt), eq(inst.endedMileage, c.mileage));

/** Deleting a visit takes back what was learned in it; restoring the visit brings it back. */
export function toggleChecks(visitId: number, live: boolean) {
  const db = getDb();
  for (const c of db.select().from(partChecks).where(and(eq(partChecks.visitId, visitId), ne(partChecks.answer, "working"))).all())
    db.update(inst).set(live ? { outcome: c.answer as "replaced" | "failed", closedAt: new Date().toISOString(), endedAt: c.checkedAt, endedMileage: c.mileage } : { outcome: null, closedAt: null, endedAt: null, endedMileage: null }).where(live ? and(eq(inst.id, c.installationId), isNull(inst.closedAt)) : endedBy(c)).run();
}

export function lastCheck(installationId: number) {
  return getDb().select({ answer: partChecks.answer, checkedAt: partChecks.checkedAt, mileage: partChecks.mileage }).from(partChecks)
    .leftJoin(maintenanceVisits, eq(maintenanceVisits.id, partChecks.visitId)).where(and(eq(partChecks.installationId, installationId), isNull(maintenanceVisits.deletedAt))).orderBy(desc(partChecks.checkedAt), desc(partChecks.id)).limit(1).get() ?? null;
}

/**
 * How parts from each supplier really lasted. A part ends when the customer says so or a
 * newer one is fitted here. "early" means it failed, or ended before 80% of its expected life.
 */
export function partPerformance(supplierId?: number, partId?: number) {
  const rows = fittings();
  const groups = new Map<string, { supplierId: number; supplier: string; part: string; fitted: number; working: number; ended: number; early: number; km: number; days: number; cost: number }>();
  for (const r of rows) {
    if (!r.supplierId || !r.supplier || (supplierId && r.supplierId !== supplierId) || (partId && r.partId !== partId)) continue;
    const end = r.endedAt ? { at: r.endedAt, km: r.endedMileage! } : r.closedAt ? null : r.next;
    const key = `${r.supplierId}|${r.nameKey}`;
    const g = groups.get(key) ?? { supplierId: r.supplierId, supplier: r.supplier, part: r.partName, fitted: 0, working: 0, ended: 0, early: 0, km: 0, days: 0, cost: 0 };
    groups.set(key, g);
    g.fitted++;
    g.cost += r.unitCost ?? 0;
    if (r.active) g.working++;
    if (!end) continue;
    const life = lifespan({ ...r, currentMileage: end.km, today: end.at, warnKm: 0, warnDays: 0 });
    g.ended++;
    g.km += life.usedKm;
    g.days += life.usedDays;
    if (r.outcome === "failed" || (life.state !== "untracked" && life.usedRatio < 0.8)) g.early++;
  }
  return [...groups.values()]
    .map(({ km, days, cost, ...g }) => ({ ...g, averageKm: g.ended ? Math.round(km / g.ended) : null, averageDays: g.ended ? Math.round(days / g.ended) : null, averageCost: Math.round(cost / g.fitted) }))
    .sort((a, b) => a.part.localeCompare(b.part, "ar") || a.early / a.fitted - b.early / b.fitted || (b.averageKm ?? 0) - (a.averageKm ?? 0));
}
export type PartPerformance = ReturnType<typeof partPerformance>[number];
