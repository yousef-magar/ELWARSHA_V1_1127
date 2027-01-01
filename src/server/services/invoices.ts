import "server-only";
import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { formatMoney, lineTotal } from "@/lib/money";
import type { InvoiceInput } from "@/lib/schemas";
import { normalize, searchable } from "@/lib/text";
import { getDb, tx } from "../db/client";
import { invoiceItems, partPurchases as buys, purchaseInvoices as invoices, spareParts, suppliers, vehicles } from "../db/schema";
import { AppError, notFound } from "../errors";
import { log, matches, offset, PAGE_SIZE, paged } from "./common";
import { changed, changedLines, day, egp } from "./changes";
import { findByIdentity, getPart, identityKey, insertPurchase, refreshCurrentPrice } from "./parts";
import { findOrCreateSupplier } from "./suppliers";
import { getUpload } from "./uploads";

const live = isNull(invoices.deletedAt);

export function listInvoices({ q, page = 1 }: { q?: string; page?: number }) {
  const db = getDb();
  const where = and(live, matches(q, suppliers.nameKey, invoices.invoiceNumber));
  const rows = db
    .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, invoiceDate: invoices.invoiceDate, itemsTotal: invoices.itemsTotal, statedTotal: invoices.statedTotal, source: invoices.source, uploadId: invoices.uploadId, supplier: suppliers.name, items: db.$count(invoiceItems, eq(invoiceItems.invoiceId, invoices.id)) })
    .from(invoices).innerJoin(suppliers, eq(suppliers.id, invoices.supplierId)).where(where).orderBy(desc(invoices.invoiceDate), desc(invoices.id)).limit(PAGE_SIZE).offset(offset(page)).all();
  return paged(rows, db.select({ n: count() }).from(invoices).innerJoin(suppliers, eq(suppliers.id, invoices.supplierId)).where(where).get()!.n, page);
}

export function getInvoice(id: number) {
  const db = getDb();
  const inv = db.select().from(invoices).where(and(eq(invoices.id, id), live)).get();
  if (!inv) throw notFound("الفاتورة");
  return {
    ...inv,
    supplier: db.select().from(suppliers).where(eq(suppliers.id, inv.supplierId)).get()!,
    vehicle: inv.vehicleId ? db.select().from(vehicles).where(eq(vehicles.id, inv.vehicleId)).get()! : null,
    items: db
      .select({ id: invoiceItems.id, partId: invoiceItems.partId, name: invoiceItems.name, quantity: invoiceItems.quantity, unitPrice: invoiceItems.unitPrice, lineTotal: invoiceItems.lineTotal, partBrand: spareParts.partBrand, partNumber: spareParts.partNumber, category: spareParts.category, compatibleVehicle: spareParts.compatibleVehicle })
      .from(invoiceItems).innerJoin(spareParts, eq(spareParts.id, invoiceItems.partId)).where(eq(invoiceItems.invoiceId, id)).orderBy(invoiceItems.id).all(),
  };
}
export type InvoiceDetail = ReturnType<typeof getInvoice>;

/** Withdraws an invoice's purchases from price history (kept as voided rows). */
function voidPurchases(invoiceId: number) {
  const db = getDb();
  const ids = db.select({ id: invoiceItems.id }).from(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
  const rows = db.update(buys).set({ deletedAt: new Date().toISOString() }).where(and(inArray(buys.invoiceItemId, ids), isNull(buys.deletedAt))).returning().all();
  rows.forEach((r) => refreshCurrentPrice(r.partId));
}

function described(id: number) {
  const i = getInvoice(id);
  return { ...i, supplier: i.supplier.name, vehicle: i.vehicle && [i.vehicle.brand, i.vehicle.model, i.vehicle.plate].filter(Boolean).join(" "), lines: i.items.map((x) => `${[x.name, x.partBrand].filter(Boolean).join(" ")} × ${x.quantity}، ${egp(x.unitPrice)}`) };
}
const money = (label: string) => [label, egp] as [string, typeof egp];
const FIELDS = { supplier: "المحل", invoiceNumber: "رقم الفاتورة", invoiceDate: ["التاريخ", day] as [string, typeof day], vehicle: "السيارة", itemsTotal: money("الإجمالي"), statedTotal: money("الإجمالي المكتوب في الفاتورة"), notes: "ملاحظات" };

/** The only path that turns a reviewed invoice into records. invoiceSchema requires confirmed: true. */
export function saveInvoice(id: number | null, input: InvoiceInput, userId: number) {
  return tx(() => {
    const db = getDb();
    const old = id === null ? null : getInvoice(id);
    if (input.uploadId && input.uploadId !== old?.uploadId) {
      getUpload(input.uploadId);
      if (db.select({ id: invoices.id }).from(invoices).where(eq(invoices.uploadId, input.uploadId)).get())
        throw new AppError(409, "ALREADY_SAVED", "حُفظت هذه الفاتورة من قبل");
    }
    if (input.vehicleId && !db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, input.vehicleId)).get()) throw notFound("السيارة");

    const before = old ? described(old.id) : null;
    const supplier = findOrCreateSupplier(input.supplierName, userId);
    const values = {
      supplierId: supplier.id, vehicleId: input.vehicleId, invoiceNumber: input.invoiceNumber, invoiceDate: input.invoiceDate, statedTotal: input.statedTotal,
      // An edit can't detach the original photo.
      source: old?.source ?? input.source, uploadId: old?.uploadId ?? input.uploadId, notes: input.notes, confirmedBy: userId, confirmedAt: new Date().toISOString(),
      itemsTotal: input.items.reduce((s, i) => s + lineTotal(i.quantity, i.unitPrice), 0),
    };
    if (old) {
      voidPurchases(old.id);
      const itemIds = old.items.map((i) => i.id);
      if (itemIds.length) db.update(buys).set({ invoiceItemId: null }).where(inArray(buys.invoiceItemId, itemIds)).run();
      db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, old.id)).run();
    }
    const inv = old ? db.update(invoices).set(values).where(eq(invoices.id, old.id)).returning().get() : db.insert(invoices).values(values).returning().get();

    for (const item of input.items) {
      const identity = { name: item.name, partBrand: item.partBrand, partNumber: item.partNumber, compatibleVehicle: item.compatibleVehicle };
      const part = item.partId
        ? getPart(item.partId)
        : (findByIdentity(identity) ??
          db.insert(spareParts).values({ ...identity, category: item.category, identityKey: identityKey(identity), searchText: searchable(...Object.values(identity)) }).returning().get());
      const line = db.insert(invoiceItems).values({ invoiceId: inv.id, partId: part.id, name: item.name, quantity: item.quantity, unitPrice: item.unitPrice, lineTotal: lineTotal(item.quantity, item.unitPrice) }).returning().get();
      insertPurchase(part.id, supplier.id, { unitPrice: item.unitPrice, quantity: item.quantity, purchasedAt: input.invoiceDate, notes: null }, line.id);
    }
    const after = described(inv.id);
    log(userId, old ? "update" : "create", "invoice", inv.id, `${old ? "تعديل فاتورة" : "فاتورة شراء"} من ${supplier.name}: ${formatMoney(inv.itemsTotal)}`, [...changed(FIELDS, before, after), ...changedLines("قطعة", before?.lines ?? [], after.lines)]);
    return inv;
  });
}

export function deleteInvoice(id: number, userId: number) {
  return tx(() => {
    const inv = getInvoice(id);
    voidPurchases(id);
    getDb().update(invoices).set({ deletedAt: new Date().toISOString() }).where(eq(invoices.id, id)).run();
    log(userId, "delete", "invoice", id, `حذف فاتورة من ${inv.supplier.name}`);
  });
}

export function restoreInvoice(id: number) {
  const db = getDb();
  const inv = db.update(invoices).set({ deletedAt: null }).where(eq(invoices.id, id)).returning().get();
  if (!inv) throw notFound("الفاتورة");
  const ids = db.select({ id: invoiceItems.id }).from(invoiceItems).where(eq(invoiceItems.invoiceId, id));
  db.update(buys).set({ deletedAt: null }).where(inArray(buys.invoiceItemId, ids)).returning().all().forEach((r) => refreshCurrentPrice(r.partId));
}

/**
 * Suggests existing parts for an extracted line. Only a full identity match is preselected;
 * a name-only match is offered for a person to choose, because brand or fitment may differ.
 */
export function suggestParts(item: { name: string; partBrand: string | null; partNumber: string | null; compatibleVehicle: string | null }) {
  const exact = findByIdentity(item);
  const key = normalize(item.name);
  const similar = key
    ? getDb().select({ id: spareParts.id, name: spareParts.name, partBrand: spareParts.partBrand, partNumber: spareParts.partNumber, compatibleVehicle: spareParts.compatibleVehicle, category: spareParts.category, currentPrice: spareParts.currentPrice })
        .from(spareParts).where(and(isNull(spareParts.deletedAt), matches(item.name, spareParts.searchText))).limit(6).all()
    : [];
  return { exactId: exact?.id ?? null, similar };
}
export type PartSuggestion = ReturnType<typeof suggestParts>["similar"][number];
