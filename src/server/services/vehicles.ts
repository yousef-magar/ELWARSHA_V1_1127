import "server-only";
import { counted } from "@/lib/count";
import { and, count, desc, eq, gt, inArray, isNull, lt, max, min, ne, or, sql } from "drizzle-orm";
import { today } from "@/lib/dates";
import type { VehicleInput } from "@/lib/schemas";
import { normalize, searchable } from "@/lib/text";
import { getDb, tx } from "../db/client";
import {
  customers, laborItems, maintenanceVisits, purchaseInvoices, suppliers, vehicleMileageHistory as mileage, vehicles, visitExpenses, visitSpareParts,
} from "../db/schema";
import { AppError, notFound } from "../errors";
import { addToCatalog } from "./catalog";
import { log, matches, offset, PAGE_SIZE, paged } from "./common";
import { changed, km } from "./changes";
import { vehicleInstallations } from "./installations";

const live = isNull(vehicles.deletedAt);
export const vehicleTitle = (v: { brand: string; model: string; year: number | null }) => [v.brand, v.model, v.year].filter(Boolean).join(" ");

export function listVehicles({ q, page = 1 }: { q?: string; page?: number }) {
  const db = getDb();
  const where = and(live, matches(q, vehicles.searchText, customers.searchText));
  const rows = db
    .select({
      id: vehicles.id, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, color: vehicles.color, plate: vehicles.plate,
      currentMileage: vehicles.currentMileage, customerId: customers.id, customer: customers.name, phone: customers.phone,
      visits: sql<number>`(select count(*) from maintenance_visits m where m.vehicle_id = vehicles.id and m.deleted_at is null)`,
      lastVisit: sql<string | null>`(select max(visit_date) from maintenance_visits m where m.vehicle_id = vehicles.id and m.deleted_at is null)`,
    })
    .from(vehicles).innerJoin(customers, eq(customers.id, vehicles.customerId))
    .where(where).orderBy(desc(vehicles.id)).limit(PAGE_SIZE).offset(offset(page)).all();
  const total = db.select({ n: count() }).from(vehicles).innerJoin(customers, eq(customers.id, vehicles.customerId)).where(where).get()!.n;
  return paged(rows, total, page);
}

export function getVehicle(id: number) {
  const row = getDb().select().from(vehicles).where(and(eq(vehicles.id, id), live)).get();
  if (!row) throw notFound("السيارة");
  return row;
}

/** Everything known about one vehicle. The vehicle file is the centre of the product. */
export function vehicleProfile(id: number) {
  const db = getDb();
  const vehicle = getVehicle(id);
  const customer = db.select().from(customers).where(eq(customers.id, vehicle.customerId)).get()!;
  const visits = db.select().from(maintenanceVisits)
    .where(and(eq(maintenanceVisits.vehicleId, id), isNull(maintenanceVisits.deletedAt)))
    .orderBy(desc(maintenanceVisits.visitDate), desc(maintenanceVisits.id)).all();
  const ids = visits.map((v) => v.id);
  const date = { visitDate: maintenanceVisits.visitDate };
  const parts = ids.length
    ? db.select({ ...date, id: visitSpareParts.id, visitId: visitSpareParts.visitId, partId: visitSpareParts.partId, name: visitSpareParts.name, quantity: visitSpareParts.quantity, unitPrice: visitSpareParts.unitPrice, unitCost: visitSpareParts.unitCost, lineTotal: visitSpareParts.lineTotal, supplier: suppliers.name })
        .from(visitSpareParts).innerJoin(maintenanceVisits, eq(maintenanceVisits.id, visitSpareParts.visitId))
        .leftJoin(suppliers, eq(suppliers.id, visitSpareParts.supplierId))
        .where(inArray(visitSpareParts.visitId, ids)).orderBy(desc(maintenanceVisits.visitDate), desc(visitSpareParts.id)).all()
    : [];
  const costs = (t: typeof laborItems | typeof visitExpenses) =>
    ids.length
      ? db.select({ ...date, id: t.id, visitId: t.visitId, description: t.description, amount: t.amount })
          .from(t).innerJoin(maintenanceVisits, eq(maintenanceVisits.id, t.visitId))
          .where(inArray(t.visitId, ids)).orderBy(desc(maintenanceVisits.visitDate)).all()
      : [];
  return {
    vehicle, customer, visits, parts, labor: costs(laborItems), expenses: costs(visitExpenses),
    installations: vehicleInstallations(id),
    mileage: db.select().from(mileage).where(eq(mileage.vehicleId, id)).orderBy(mileage.recordedAt, mileage.mileage).all(),
    invoices: db.select({ id: purchaseInvoices.id, invoiceDate: purchaseInvoices.invoiceDate, itemsTotal: purchaseInvoices.itemsTotal, uploadId: purchaseInvoices.uploadId, supplier: suppliers.name })
      .from(purchaseInvoices).innerJoin(suppliers, eq(suppliers.id, purchaseInvoices.supplierId))
      .where(and(eq(purchaseInvoices.vehicleId, id), isNull(purchaseInvoices.deletedAt))).orderBy(desc(purchaseInvoices.invoiceDate)).all(),
  };
}

/** The car a photo belongs to, if it is already on file. */
export function findByIdentity(plate: string, vin: string): VehicleOption | undefined {
  const tight = (v: string | null) => normalize(v).replace(/ /g, "");
  const p = tight(plate), c = tight(vin);
  const all = getDb().select({ id: vehicles.id, plate: vehicles.plate, vin: vehicles.vin }).from(vehicles).where(live).all();
  const hit = (c.length >= 11 && all.find((v) => tight(v.vin) === c)) || (p.length >= 4 && all.find((v) => tight(v.plate) === p));
  return hit ? vehicleOption(hit.id) : undefined;
}

const row = ({ currentMileage: _m, ...i }: VehicleInput) => ({ ...i, searchText: searchable(i.brand, i.model, i.year, i.plate, i.vin, i.color) });

/** The current reading is the latest-dated one; on the same day the higher one wins. */
export function recomputeMileage(vehicleId: number) {
  const last = getDb().select().from(mileage).where(eq(mileage.vehicleId, vehicleId)).orderBy(desc(mileage.recordedAt), desc(mileage.mileage)).limit(1).get();
  if (last) getDb().update(vehicles).set({ currentMileage: last.mileage }).where(eq(vehicles.id, vehicleId)).run();
}

/** Odometers only go up. A reading that disagrees with its neighbours needs an explicit OK. */
export function checkMileage(vehicleId: number, date: string, value: number, exceptVisitId?: number) {
  const scope = and(eq(mileage.vehicleId, vehicleId), exceptVisitId ? or(isNull(mileage.visitId), ne(mileage.visitId, exceptVisitId)) : undefined);
  const db = getDb();
  const before = db.select({ m: max(mileage.mileage) }).from(mileage).where(and(scope, lt(mileage.recordedAt, date))).get()!.m;
  const after = db.select({ m: min(mileage.mileage) }).from(mileage).where(and(scope, gt(mileage.recordedAt, date))).get()!.m;
  const fmt = (n: number) => n.toLocaleString("en-US");
  if (before !== null && value < before)
    throw new AppError(409, "MILEAGE_CHECK", `القراءة ${fmt(value)} كم أقل من قراءة سابقة (${fmt(before)} كم).`);
  if (after !== null && value > after)
    throw new AppError(409, "MILEAGE_CHECK", `القراءة ${fmt(value)} كم أكبر من قراءة بتاريخ أحدث (${fmt(after)} كم).`);
}

/** A typed-in reading replaces another typed-in reading from the same day, so typos can be corrected. */
function recordManual(vehicleId: number, value: number, source: "initial" | "manual") {
  const at = today();
  const db = getDb();
  const same = db.select().from(mileage).where(and(eq(mileage.vehicleId, vehicleId), eq(mileage.recordedAt, at), isNull(mileage.visitId))).get();
  if (same) db.update(mileage).set({ mileage: value }).where(eq(mileage.id, same.id)).run();
  else db.insert(mileage).values({ vehicleId, mileage: value, recordedAt: at, source }).run();
  recomputeMileage(vehicleId);
}

function requireCustomer(id: number) {
  if (!getDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, id), isNull(customers.deletedAt))).get()) throw notFound("العميل");
}

/** A saved vehicle in the words the log uses. */
function described(v: typeof vehicles.$inferSelect) {
  return { ...v, customer: getDb().select({ name: customers.name }).from(customers).where(eq(customers.id, v.customerId)).get()!.name };
}
const FIELDS = { customer: "العميل", brand: "الماركة", model: "الموديل", year: "سنة الصنع", color: "اللون", plate: "اللوحة", vin: "رقم الشاسيه", currentMileage: ["العداد", km] as [string, typeof km], notes: "ملاحظات" };

export function createVehicle(input: VehicleInput, userId: number) {
  return tx(() => {
    requireCustomer(input.customerId);
    addToCatalog(input, userId);
    const v = getDb().insert(vehicles).values(row(input)).returning().get();
    recordManual(v.id, input.currentMileage, "initial");
    log(userId, "create", "vehicle", v.id, `سيارة جديدة: ${vehicleTitle(v)}`, changed(FIELDS, null, described(getVehicle(v.id))));
    return getVehicle(v.id);
  });
}

export function updateVehicle(id: number, input: VehicleInput, userId: number) {
  return tx(() => {
    const old = getVehicle(id);
    requireCustomer(input.customerId);
    addToCatalog(input, userId);
    const before = described(old);
    getDb().update(vehicles).set(row(input)).where(eq(vehicles.id, id)).run();
    if (old.currentMileage !== input.currentMileage) {
      // A form left open while a visit moved the reading on must not turn it back.
      if (input.currentMileage < old.currentMileage) throw new AppError(422, "MILEAGE_LOWER", `القراءة أقل من القراءة الحالية (${km(old.currentMileage)}). لتصحيح قراءة خاطئة استخدم «تحديث العداد».`);
      recordManual(id, input.currentMileage, "manual");
    }
    log(userId, "update", "vehicle", id, `تعديل بيانات السيارة: ${vehicleTitle(input)}`, changed(FIELDS, before, described(getVehicle(id))));
    return getVehicle(id);
  });
}

export function updateMileage(id: number, value: number, confirmed: boolean, userId: number) {
  return tx(() => {
    const v = getVehicle(id);
    if (!confirmed) {
      checkMileage(id, today(), value);
      if (value < v.currentMileage) throw new AppError(409, "MILEAGE_CHECK", `القراءة أقل من القراءة الحالية (${v.currentMileage.toLocaleString("en-US")} كم).`);
    }
    recordManual(id, value, "manual");
    if (getVehicle(id).currentMileage !== value) throw new AppError(422, "MILEAGE_VISIT", "توجد زيارة بتاريخ اليوم بقراءة أعلى. صحّح العداد من الزيارة نفسها.");
    log(userId, "update", "vehicle", id, `عداد ${vehicleTitle(v)}: ${km(value)}`, [{ label: "العداد", from: km(v.currentMileage), to: km(value) }]);
    return getVehicle(id);
  });
}

export function deleteVehicle(id: number, userId: number) {
  return tx(() => {
    const v = getVehicle(id);
    const n = getDb().select({ n: count() }).from(maintenanceVisits).where(and(eq(maintenanceVisits.vehicleId, id), isNull(maintenanceVisits.deletedAt))).get()!.n;
    if (n) throw new AppError(409, "HAS_VISITS", `للسيارة ${counted(n, "visit")} مسجّلة، ويجب أن يبقى سجل الصيانة محفوظًا. احذف الزيارات أولًا إذا كنت متأكدًا.`);
    getDb().update(vehicles).set({ deletedAt: new Date().toISOString() }).where(eq(vehicles.id, id)).run();
    log(userId, "delete", "vehicle", id, `حذف السيارة: ${vehicleTitle(v)}`);
  });
}

/** Lightweight picker results. */
export function searchVehicles(q: string, limit = 8) {
  return getDb()
    .select({ id: vehicles.id, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, plate: vehicles.plate, currentMileage: vehicles.currentMileage, customerId: customers.id, customer: customers.name, phone: customers.phone })
    .from(vehicles).innerJoin(customers, eq(customers.id, vehicles.customerId))
    .where(and(live, matches(q, vehicles.searchText, customers.searchText))).orderBy(desc(vehicles.id)).limit(limit).all();
}
export type VehicleOption = ReturnType<typeof searchVehicles>[number];


export function vehicleOption(id: number): VehicleOption | undefined {
  return getDb()
    .select({ id: vehicles.id, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, plate: vehicles.plate, currentMileage: vehicles.currentMileage, customerId: customers.id, customer: customers.name, phone: customers.phone })
    .from(vehicles).innerJoin(customers, eq(customers.id, vehicles.customerId)).where(and(live, eq(vehicles.id, id))).get();
}
