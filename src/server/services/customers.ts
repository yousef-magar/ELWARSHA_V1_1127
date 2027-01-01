import "server-only";
import { counted } from "@/lib/count";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { CustomerInput } from "@/lib/schemas";
import { searchable } from "@/lib/text";
import { getDb, tx } from "../db/client";
import { customers, maintenanceVisits, vehicles } from "../db/schema";
import { AppError, notFound } from "../errors";
import { log, matches, offset, PAGE_SIZE, paged } from "./common";
import { changed, day } from "./changes";

const live = isNull(customers.deletedAt);

export function listCustomers({ q, page = 1 }: { q?: string; page?: number }) {
  const where = and(live, matches(q, customers.searchText));
  const db = getDb();
  const rows = db
    .select({
      id: customers.id, name: customers.name, phone: customers.phone, occupation: customers.occupation, registeredAt: customers.registeredAt,
      vehicles: sql<number>`(select count(*) from vehicles v where v.customer_id = customers.id and v.deleted_at is null)`,
      visits: sql<number>`(select count(*) from maintenance_visits m where m.customer_id = customers.id and m.deleted_at is null)`,
      lastVisit: sql<string | null>`(select max(visit_date) from maintenance_visits m where m.customer_id = customers.id and m.deleted_at is null)`,
    })
    .from(customers).where(where).orderBy(desc(customers.id)).limit(PAGE_SIZE).offset(offset(page)).all();
  return paged(rows, db.select({ n: count() }).from(customers).where(where).get()!.n, page);
}

export function getCustomer(id: number) {
  const row = getDb().select().from(customers).where(and(eq(customers.id, id), live)).get();
  if (!row) throw notFound("العميل");
  return row;
}

export function customerProfile(id: number) {
  const db = getDb();
  const customer = getCustomer(id);
  return {
    customer,
    vehicles: db.select().from(vehicles).where(and(eq(vehicles.customerId, id), isNull(vehicles.deletedAt))).orderBy(desc(vehicles.id)).all(),
    visits: db
      .select({
        id: maintenanceVisits.id, visitDate: maintenanceVisits.visitDate, status: maintenanceVisits.status, complaint: maintenanceVisits.complaint,
        mileage: maintenanceVisits.mileage, total: maintenanceVisits.total, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, color: vehicles.color,
      })
      .from(maintenanceVisits).innerJoin(vehicles, eq(vehicles.id, maintenanceVisits.vehicleId))
      .where(and(eq(maintenanceVisits.customerId, id), isNull(maintenanceVisits.deletedAt)))
      .orderBy(desc(maintenanceVisits.visitDate), desc(maintenanceVisits.id)).all(),
  };
}

const FIELDS = { name: "الاسم", phone: "الهاتف", address: "العنوان", occupation: "الوظيفة", notes: "ملاحظات", registeredAt: ["تاريخ التسجيل", day] as [string, typeof day] };
const withSearch = (i: CustomerInput) => ({ ...i, searchText: searchable(i.name, i.phone) });

export function createCustomer(input: CustomerInput, userId: number, allowDuplicate = false) {
  return tx(() => {
    const twin = getDb().select().from(customers).where(and(eq(customers.phone, input.phone), live)).get();
    if (twin && !allowDuplicate)
      throw new AppError(409, "DUPLICATE_PHONE", `هذا الرقم مسجّل باسم "${twin.name}"`, { customerId: twin.id });
    const row = getDb().insert(customers).values(withSearch(input)).returning().get();
    log(userId, "create", "customer", row.id, `عميل جديد: ${row.name}`, changed(FIELDS, null, row));
    return row;
  });
}

export function updateCustomer(id: number, input: CustomerInput, userId: number) {
  return tx(() => {
    const old = getCustomer(id);
    const row = getDb().update(customers).set(withSearch(input)).where(eq(customers.id, id)).returning().get();
    log(userId, "update", "customer", id, `تعديل بيانات العميل: ${row.name}`, changed(FIELDS, old, row));
    return row;
  });
}

export function deleteCustomer(id: number, userId: number) {
  return tx(() => {
    const c = getCustomer(id);
    const n = getDb().select({ n: count() }).from(vehicles).where(and(eq(vehicles.customerId, id), isNull(vehicles.deletedAt))).get()!.n;
    if (n) throw new AppError(409, "HAS_VEHICLES", `للعميل ${counted(n, "car")} مسجّلة. احذف السيارات أو انقلها إلى عميل آخر أولًا.`);
    getDb().update(customers).set({ deletedAt: new Date().toISOString() }).where(eq(customers.id, id)).run();
    log(userId, "delete", "customer", id, `حذف العميل: ${c.name}`);
  });
}
