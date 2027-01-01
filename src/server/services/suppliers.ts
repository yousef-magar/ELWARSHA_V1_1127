import "server-only";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { SupplierInput } from "@/lib/schemas";
import { normalize } from "@/lib/text";
import { getDb, tx } from "../db/client";
import { partPurchases as buys, purchaseInvoices, spareParts, suppliers } from "../db/schema";
import { AppError, notFound } from "../errors";
import { log, matches, offset, PAGE_SIZE, paged } from "./common";
import { changed } from "./changes";

const live = isNull(suppliers.deletedAt);
/** "محل أحمد" and "أحمد" are the same store. */
export const supplierKey = (name: string) => {
  const n = normalize(name);
  return n.replace(/^(محل|متجر|موسسه|شركه)\s+/, "") || n;
};

export function findOrCreateSupplier(name: string, userId: number) {
  const nameKey = supplierKey(name);
  const db = getDb();
  const found = db.select().from(suppliers).where(and(eq(suppliers.nameKey, nameKey), live)).get();
  if (found) return found;
  const row = db.insert(suppliers).values({ name, nameKey }).returning().get();
  log(userId, "create", "supplier", row.id, `مورد جديد: ${name}`);
  return row;
}

export function supplierNames() {
  return getDb().select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(live).orderBy(suppliers.name).all();
}

export function listSuppliers({ q, page = 1 }: { q?: string; page?: number }) {
  const db = getDb();
  const where = and(live, matches(q, suppliers.nameKey, suppliers.phone));
  const stat = <T,>(expr: string) => sql<T>`(select ${sql.raw(expr)} from part_purchases p where p.supplier_id = suppliers.id and p.deleted_at is null)`;
  const rows = db
    .select({
      id: suppliers.id, name: suppliers.name, phone: suppliers.phone, address: suppliers.address,
      purchases: stat<number>("count(*)"), spent: stat<number>("coalesce(sum(round(p.quantity * p.unit_price)), 0)"), last: stat<string | null>("max(p.purchased_at)"),
    })
    .from(suppliers).where(where).orderBy(desc(suppliers.id)).limit(PAGE_SIZE).offset(offset(page)).all();
  return paged(rows, db.select({ n: count() }).from(suppliers).where(where).get()!.n, page);
}

export function getSupplier(id: number) {
  const s = getDb().select().from(suppliers).where(and(eq(suppliers.id, id), live)).get();
  if (!s) throw notFound("المورد");
  return s;
}

export function supplierProfile(id: number) {
  const db = getDb();
  return {
    supplier: getSupplier(id),
    purchases: db
      .select({ id: buys.id, purchasedAt: buys.purchasedAt, unitPrice: buys.unitPrice, quantity: buys.quantity, partId: spareParts.id, part: spareParts.name, partBrand: spareParts.partBrand, compatibleVehicle: spareParts.compatibleVehicle })
      .from(buys).innerJoin(spareParts, eq(spareParts.id, buys.partId))
      .where(and(eq(buys.supplierId, id), isNull(buys.deletedAt))).orderBy(desc(buys.purchasedAt), desc(buys.id)).all(),
    invoices: db
      .select({ id: purchaseInvoices.id, invoiceDate: purchaseInvoices.invoiceDate, invoiceNumber: purchaseInvoices.invoiceNumber, itemsTotal: purchaseInvoices.itemsTotal })
      .from(purchaseInvoices).where(and(eq(purchaseInvoices.supplierId, id), isNull(purchaseInvoices.deletedAt))).orderBy(desc(purchaseInvoices.invoiceDate)).all(),
  };
}

const FIELDS = { name: "الاسم", phone: "الهاتف", address: "العنوان", notes: "ملاحظات" };
export function saveSupplier(id: number | null, input: SupplierInput, userId: number) {
  return tx(() => {
    const db = getDb();
    const nameKey = supplierKey(input.name);
    const twin = db.select().from(suppliers).where(and(eq(suppliers.nameKey, nameKey), live)).get();
    if (twin && twin.id !== id) throw new AppError(409, "DUPLICATE", `يوجد مورد مسجّل بالاسم نفسه: ${twin.name}`);
    const old = id === null ? null : getSupplier(id);
    const row = id === null
      ? db.insert(suppliers).values({ ...input, nameKey }).returning().get()
      : db.update(suppliers).set({ ...input, nameKey }).where(eq(suppliers.id, id)).returning().get();
    log(userId, id === null ? "create" : "update", "supplier", row.id, `${id === null ? "مورد جديد" : "تعديل مورد"}: ${row.name}`, changed(FIELDS, old, row));
    return row;
  });
}

export function deleteSupplier(id: number, userId: number) {
  return tx(() => {
    const s = getSupplier(id);
    getDb().update(suppliers).set({ deletedAt: new Date().toISOString() }).where(eq(suppliers.id, id)).run();
    log(userId, "delete", "supplier", id, `حذف المورد: ${s.name}`);
  });
}
