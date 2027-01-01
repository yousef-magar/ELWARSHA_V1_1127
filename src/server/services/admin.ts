import "server-only";
import { eq, isNotNull, sql } from "drizzle-orm";
import { getDb, tx } from "../db/client";
import { customers, maintenanceVisits, purchaseInvoices, spareParts, suppliers, vehicles } from "../db/schema";
import { AppError } from "../errors";
import { log, type Entity } from "./common";
import { restoreInvoice } from "./invoices";
import { restoreVisit } from "./visits";

export type TrashEntity = Exclude<Entity, "user" | "settings" | "catalog" | "backup">;
export function trash() {
  const db = getDb();
  const out: { entity: TrashEntity; id: number; label: string; deletedAt: string }[] = [];
  const add = (entity: TrashEntity, rows: { id: number; label: string; deletedAt: string | null }[]) => rows.forEach((r) => out.push({ entity, ...r, deletedAt: r.deletedAt! }));
  add("customer", db.select({ id: customers.id, label: customers.name, deletedAt: customers.deletedAt }).from(customers).where(isNotNull(customers.deletedAt)).all());
  add("vehicle", db.select({ id: vehicles.id, label: sql<string>`${vehicles.brand} || ' ' || ${vehicles.model}`, deletedAt: vehicles.deletedAt }).from(vehicles).where(isNotNull(vehicles.deletedAt)).all());
  add("visit", db.select({ id: maintenanceVisits.id, label: maintenanceVisits.complaint, deletedAt: maintenanceVisits.deletedAt }).from(maintenanceVisits).where(isNotNull(maintenanceVisits.deletedAt)).all());
  add("part", db.select({ id: spareParts.id, label: spareParts.name, deletedAt: spareParts.deletedAt }).from(spareParts).where(isNotNull(spareParts.deletedAt)).all());
  add("supplier", db.select({ id: suppliers.id, label: suppliers.name, deletedAt: suppliers.deletedAt }).from(suppliers).where(isNotNull(suppliers.deletedAt)).all());
  add("invoice", db.select({ id: purchaseInvoices.id, label: suppliers.name, deletedAt: purchaseInvoices.deletedAt }).from(purchaseInvoices).innerJoin(suppliers, eq(suppliers.id, purchaseInvoices.supplierId)).where(isNotNull(purchaseInvoices.deletedAt)).all());
  return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

const KIND: Record<TrashEntity, string> = { customer: "العميل", vehicle: "السيارة", visit: "الزيارة", part: "القطعة", supplier: "المورد", invoice: "الفاتورة" };
export function restore(entity: TrashEntity, id: number, userId: number) {
  tx(() => {
    const db = getDb();
    const label = trash().find((t) => t.entity === entity && t.id === id)?.label;
    const parentGone = (t: typeof customers | typeof vehicles, pid: number) => !!db.select().from(t).where(eq(t.id, pid)).get()?.deletedAt;
    try {
      if (entity === "visit") {
        const v = db.select().from(maintenanceVisits).where(eq(maintenanceVisits.id, id)).get();
        if (v && parentGone(vehicles, v.vehicleId)) throw new AppError(409, "PARENT_DELETED", "استعد السيارة أولًا");
        restoreVisit(id);
      } else if (entity === "invoice") restoreInvoice(id);
      else {
        if (entity === "vehicle") {
          const v = db.select().from(vehicles).where(eq(vehicles.id, id)).get();
          if (v && parentGone(customers, v.customerId)) throw new AppError(409, "PARENT_DELETED", "استعد العميل أولًا");
        }
        const table = { customer: customers, vehicle: vehicles, part: spareParts, supplier: suppliers }[entity];
        db.update(table).set({ deletedAt: null }).where(eq(table.id, id)).run();
      }
    } catch (e) {
      if (e instanceof Error && "code" in e && String(e.code).startsWith("SQLITE_CONSTRAINT"))
        throw new AppError(409, "DUPLICATE", "يوجد حاليًا سجل آخر بالبيانات نفسها");
      throw e;
    }
    log(userId, "restore", entity, id, `استرجاع ${KIND[entity]}${label ? `: ${label}` : ""}`);
  });
}
