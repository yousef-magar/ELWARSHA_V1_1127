import "server-only";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { formatMoney } from "@/lib/money";
import type { PartCreateInput, PartInput, PurchaseInput } from "@/lib/schemas";
import { comparePrices } from "@/lib/prices";
import { normalize, searchable } from "@/lib/text";
import { getDb, tx } from "../db/client";
import { customers, maintenanceVisits, partPurchases as buys, spareParts, suppliers, vehicles, visitSpareParts } from "../db/schema";
import { AppError, notFound } from "../errors";
import { log, matches, offset, PAGE_SIZE, paged } from "./common";
import { changed, day, egp, LIFE, type Change } from "./changes";
import { findOrCreateSupplier } from "./suppliers";

const live = isNull(spareParts.deletedAt);

export interface Identity { name: string; partBrand: string | null; partNumber: string | null; compatibleVehicle: string | null }
/** Two purchases are comparable only when all four match. */
export const identityKey = (p: Identity) => [p.name, p.partBrand, p.partNumber, p.compatibleVehicle].map(normalize).join("|");
const derived = (p: Identity) => ({ identityKey: identityKey(p), searchText: searchable(p.name, p.partBrand, p.partNumber, p.compatibleVehicle) });

export const partLabel = (p: Identity) => [p.name, p.partBrand, p.compatibleVehicle].filter(Boolean).join(" - ");

export function findByIdentity(p: Identity) {
  return getDb().select().from(spareParts).where(and(eq(spareParts.identityKey, identityKey(p)), live)).get();
}

export function listParts({ q, page = 1, category }: { q?: string; page?: number; category?: string }) {
  const db = getDb();
  const where = and(live, matches(q, spareParts.searchText), category ? eq(spareParts.category, category) : undefined);
  const rows = db
    .select({
      id: spareParts.id, name: spareParts.name, partBrand: spareParts.partBrand, partNumber: spareParts.partNumber, category: spareParts.category,
      compatibleVehicle: spareParts.compatibleVehicle, currentPrice: spareParts.currentPrice,
      purchased: sql<number>`(select coalesce(sum(quantity),0) from part_purchases p where p.part_id = spare_parts.id and p.deleted_at is null)`,
      stores: sql<number>`(select count(distinct supplier_id) from part_purchases p where p.part_id = spare_parts.id and p.deleted_at is null)`,
      lastPurchase: sql<string | null>`(select max(purchased_at) from part_purchases p where p.part_id = spare_parts.id and p.deleted_at is null)`,
    })
    .from(spareParts).where(where).orderBy(desc(spareParts.id)).limit(PAGE_SIZE).offset(offset(page)).all();
  return paged(rows, db.select({ n: count() }).from(spareParts).where(where).get()!.n, page);
}

export function getPart(id: number) {
  const p = getDb().select().from(spareParts).where(and(eq(spareParts.id, id), live)).get();
  if (!p) throw notFound("القطعة");
  return p;
}

export function partPurchasesOf(partId: number) {
  return getDb()
    .select({ id: buys.id, supplierId: suppliers.id, supplier: suppliers.name, unitPrice: buys.unitPrice, quantity: buys.quantity, purchasedAt: buys.purchasedAt, notes: buys.notes, invoiceItemId: buys.invoiceItemId, invoiceId: sql<number | null>`(select invoice_id from invoice_items i where i.id = part_purchases.invoice_item_id)` })
    .from(buys).innerJoin(suppliers, eq(suppliers.id, buys.supplierId))
    .where(and(eq(buys.partId, partId), isNull(buys.deletedAt))).orderBy(desc(buys.purchasedAt), desc(buys.id)).all();
}

export function partProfile(id: number) {
  const purchases = partPurchasesOf(id);
  return {
    part: getPart(id), purchases, prices: comparePrices(purchases),
    usage: getDb()
      .select({ id: visitSpareParts.id, visitId: maintenanceVisits.id, visitDate: maintenanceVisits.visitDate, mileage: maintenanceVisits.mileage, quantity: visitSpareParts.quantity, unitPrice: visitSpareParts.unitPrice, vehicleId: vehicles.id, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, customer: customers.name })
      .from(visitSpareParts).innerJoin(maintenanceVisits, eq(maintenanceVisits.id, visitSpareParts.visitId))
      .innerJoin(vehicles, eq(vehicles.id, maintenanceVisits.vehicleId)).innerJoin(customers, eq(customers.id, maintenanceVisits.customerId))
      .where(and(eq(visitSpareParts.partId, id), isNull(maintenanceVisits.deletedAt))).orderBy(desc(maintenanceVisits.visitDate)).all(),
  };
}

/** Picker results with the latest purchase, so a visit line can be filled in one click. */
export function searchParts(q: string, limit = 8) {
  // Outer tables are named by hand: Drizzle writes a bare "id" in single-table queries, which would bind to the inner table.
  const last = (col: string) => sql<number | null>`(select ${sql.raw(col)} from part_purchases p where p.part_id = spare_parts.id and p.deleted_at is null order by purchased_at desc, id desc limit 1)`;
  return getDb()
    .select({ id: spareParts.id, name: spareParts.name, partBrand: spareParts.partBrand, partNumber: spareParts.partNumber, category: spareParts.category, compatibleVehicle: spareParts.compatibleVehicle, currentPrice: spareParts.currentPrice, lifespanKm: spareParts.lifespanKm, lifespanMonths: spareParts.lifespanMonths, supplierId: last("supplier_id"), supplier: sql<string | null>`(select s.name from part_purchases p join suppliers s on s.id = p.supplier_id where p.part_id = spare_parts.id and p.deleted_at is null order by purchased_at desc, p.id desc limit 1)` })
    .from(spareParts).where(and(live, matches(q, spareParts.searchText))).orderBy(desc(spareParts.id)).limit(limit).all();
}
export type PartOption = ReturnType<typeof searchParts>[number];

/** currentPrice is a convenience copy of the newest purchase. History rows are never touched here. */
export function refreshCurrentPrice(partId: number) {
  const last = getDb().select({ p: buys.unitPrice }).from(buys).where(and(eq(buys.partId, partId), isNull(buys.deletedAt))).orderBy(desc(buys.purchasedAt), desc(buys.id)).limit(1).get();
  getDb().update(spareParts).set({ currentPrice: last?.p ?? null }).where(eq(spareParts.id, partId)).run();
}

export function insertPurchase(partId: number, supplierId: number, p: Omit<PurchaseInput, "supplierName">, invoiceItemId: number | null = null) {
  const row = getDb().insert(buys).values({ partId, supplierId, invoiceItemId, unitPrice: p.unitPrice, quantity: p.quantity, purchasedAt: p.purchasedAt, notes: p.notes }).returning().get();
  refreshCurrentPrice(partId);
  return row;
}

const FIELDS = { name: "الاسم", partBrand: "ماركة القطعة", partNumber: "رقم القطعة", category: "الفئة", compatibleVehicle: "مناسبة لـ", ...LIFE, notes: "ملاحظات" };
const bought = (p: PurchaseInput): Change[] => [
  { label: "من", from: null, to: p.supplierName }, { label: "سعر الشراء", from: null, to: egp(p.unitPrice) }, { label: "الكمية", from: null, to: String(p.quantity) },
  { label: "تاريخ الشراء", from: null, to: day(p.purchasedAt) }, ...(p.notes ? [{ label: "ملاحظات", from: null, to: p.notes }] : []),
];

/** Saves a part. If the identical part exists and a purchase came with it, the purchase joins its history. */
export function createPart({ purchase, ...input }: PartCreateInput, userId: number) {
  return tx(() => {
    let part = findByIdentity(input);
    const existed = !!part;
    if (part && !purchase) throw new AppError(409, "DUPLICATE", "هذه القطعة مسجّلة بالفعل. سجّل لها عملية شراء جديدة بدلًا من تكرارها.", { partId: part.id });
    part ??= getDb().insert(spareParts).values({ ...input, ...derived(input) }).returning().get();
    if (purchase) insertPurchase(part.id, findOrCreateSupplier(purchase.supplierName, userId).id, purchase);
    log(userId, existed ? "update" : "create", "part", part.id, `${existed ? "شراء جديد" : "قطعة جديدة"}: ${part.name}${purchase ? ` بسعر ${formatMoney(purchase.unitPrice)}` : ""}`, [...(existed ? [] : changed(FIELDS, null, part)), ...(purchase ? bought(purchase) : [])]);
    return { ...getPart(part.id), existed };
  });
}

export function updatePart(id: number, input: PartInput, userId: number) {
  return tx(() => {
    const old = getPart(id);
    const twin = findByIdentity(input);
    if (twin && twin.id !== id) throw new AppError(409, "DUPLICATE", "توجد قطعة أخرى مسجّلة بالبيانات نفسها", { partId: twin.id });
    const row = getDb().update(spareParts).set({ ...input, ...derived(input) }).where(eq(spareParts.id, id)).returning().get();
    log(userId, "update", "part", id, `تعديل قطعة: ${row.name}`, changed(FIELDS, old, row));
    return row;
  });
}

export function addPurchase(partId: number, input: PurchaseInput, userId: number) {
  return tx(() => {
    const part = getPart(partId);
    const row = insertPurchase(partId, findOrCreateSupplier(input.supplierName, userId).id, input);
    log(userId, "create", "part", partId, `شراء ${part.name} بسعر ${formatMoney(input.unitPrice)}`, bought(input));
    return row;
  });
}

/** Voids a mistyped purchase. Invoice purchases are corrected through their invoice. */
export function voidPurchase(id: number, userId: number) {
  return tx(() => {
    const p = getDb().select().from(buys).where(and(eq(buys.id, id), isNull(buys.deletedAt))).get();
    if (!p) throw notFound("عملية الشراء");
    if (p.invoiceItemId) throw new AppError(409, "FROM_INVOICE", "هذه العملية مصدرها فاتورة. عدّل الفاتورة نفسها.");
    getDb().update(buys).set({ deletedAt: new Date().toISOString() }).where(eq(buys.id, id)).run();
    refreshCurrentPrice(p.partId);
    log(userId, "delete", "part", p.partId, `إلغاء عملية شراء: ${getDb().select().from(spareParts).where(eq(spareParts.id, p.partId)).get()!.name}`, [{ label: "سعر الشراء", from: egp(p.unitPrice), to: null }, { label: "الكمية", from: String(p.quantity), to: null }, { label: "تاريخ الشراء", from: day(p.purchasedAt), to: null }]);
  });
}

export function deletePart(id: number, userId: number) {
  return tx(() => {
    const p = getPart(id);
    getDb().update(spareParts).set({ deletedAt: new Date().toISOString() }).where(eq(spareParts.id, id)).run();
    log(userId, "delete", "part", id, `حذف القطعة: ${p.name}`);
  });
}
