import "server-only";
import { and, between, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { addDays, addMonths, monthStart, today } from "@/lib/dates";
import { getDb } from "../db/client";
import { customers, maintenanceVisits as visits, partPurchases as buys, spareParts, suppliers, vehicles, visitSpareParts } from "../db/schema";
import { recentActivity } from "./common";
import { reminders } from "./installations";
import { openVisits } from "./visits";

const DONE = ["completed", "delivered"] as const;
/** Revenue counts finished visits only, dated by visit date. */
const earned = (from: string, to: string) => and(isNull(visits.deletedAt), inArray(visits.status, [...DONE]), between(visits.visitDate, from, to));
const sum = (c: unknown) => sql<number>`coalesce(sum(${c}), 0)`;
const spend = sum(sql`round(${buys.quantity} * ${buys.unitPrice})`);

export function finance(from: string, to: string) {
  const db = getDb();
  const r = db
    .select({ visits: count(), revenue: sum(visits.total), parts: sum(visits.partsTotal), partsCost: sum(visits.partsCost), labor: sum(visits.laborTotal), expenses: sum(visits.expensesTotal) })
    .from(visits).where(earned(from, to)).get()!;
  const purchases = db.select({ v: spend }).from(buys).where(and(isNull(buys.deletedAt), between(buys.purchasedAt, from, to))).get()!.v;
  return { ...r, purchases, profit: r.revenue - r.partsCost - r.expenses };
}
export type Finance = ReturnType<typeof finance>;

/** One row per month, empty months included. */
export function monthly(from: string, to: string) {
  const ym = sql<string>`substr(${visits.visitDate}, 1, 7)`;
  const rows = getDb().select({ month: ym, revenue: sum(visits.total), cost: sum(sql`${visits.partsCost} + ${visits.expensesTotal}`), labor: sum(visits.laborTotal) })
    .from(visits).where(earned(from, to)).groupBy(ym).all();
  const by = new Map(rows.map((r) => [r.month, r]));
  const out: { month: string; revenue: number; cost: number; labor: number }[] = [];
  for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) {
    const k = m.slice(0, 7);
    out.push(by.get(k) ?? { month: k, revenue: 0, cost: 0, labor: 0 });
  }
  return out;
}

export function dailyVisits(from: string, to: string) {
  const rows = getDb().select({ day: visits.visitDate, n: count() }).from(visits).where(and(isNull(visits.deletedAt), between(visits.visitDate, from, to))).groupBy(visits.visitDate).all();
  const by = new Map(rows.map((r) => [r.day, r.n]));
  const out: { day: string; visits: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ day: d, visits: by.get(d) ?? 0 });
  return out;
}

export function dashboard() {
  const db = getDb();
  const now = today();
  const alerts = reminders();
  const n = (r: { n: number } | undefined) => r?.n ?? 0;
  const byStatus = Object.fromEntries(db.select({ s: visits.status, n: count() }).from(visits).where(isNull(visits.deletedAt)).groupBy(visits.status).all().map((r) => [r.s, r.n]));
  const c = (...s: string[]) => s.reduce((a, k) => a + (byStatus[k] ?? 0), 0);
  return {
    today: now,
    counts: {
      customers: n(db.select({ n: count() }).from(customers).where(isNull(customers.deletedAt)).get()),
      vehicles: n(db.select({ n: count() }).from(vehicles).where(isNull(vehicles.deletedAt)).get()),
      visitsToday: n(db.select({ n: count() }).from(visits).where(and(isNull(visits.deletedAt), eq(visits.visitDate, now))).get()),
      active: c("pending", "in_progress", "waiting_parts"),
      completed: c(...DONE),
    },
    month: finance(monthStart(now), now),
    previousMonth: finance(addMonths(monthStart(now), -1), addDays(monthStart(now), -1)),
    months: monthly(addMonths(monthStart(now), -5), now),
    days: dailyVisits(addDays(now, -13), now),
    open: openVisits(),
    reminders: alerts.slice(0, 5),
    alerts: alerts.length,
    activity: recentActivity(8),
  };
}

export function report(from: string, to: string) {
  const db = getDb();
  const label = sql<string>`coalesce(${spareParts.name}, ${visitSpareParts.name})`;
  return {
    totals: finance(from, to),
    months: monthly(from, to),
    topParts: db.select({ partId: visitSpareParts.partId, name: label, compatibleVehicle: spareParts.compatibleVehicle, quantity: sum(visitSpareParts.quantity), revenue: sum(visitSpareParts.lineTotal) })
      .from(visitSpareParts).innerJoin(visits, eq(visits.id, visitSpareParts.visitId)).leftJoin(spareParts, eq(spareParts.id, visitSpareParts.partId))
      .where(earned(from, to)).groupBy(visitSpareParts.partId, label).orderBy(desc(sum(visitSpareParts.quantity))).limit(8).all(),
    topVehicles: db.select({ id: vehicles.id, brand: vehicles.brand, model: vehicles.model, year: vehicles.year, customer: customers.name, visits: count(), total: sum(visits.total) })
      .from(visits).innerJoin(vehicles, eq(vehicles.id, visits.vehicleId)).innerJoin(customers, eq(customers.id, vehicles.customerId))
      .where(earned(from, to)).groupBy(vehicles.id).orderBy(desc(count()), desc(sum(visits.total))).limit(8).all(),
    suppliers: db.select({ id: suppliers.id, name: suppliers.name, purchases: count(), spent: spend })
      .from(buys).innerJoin(suppliers, eq(suppliers.id, buys.supplierId)).where(and(isNull(buys.deletedAt), between(buys.purchasedAt, from, to)))
      .groupBy(suppliers.id).orderBy(desc(spend)).limit(8).all(),
  };
}

/** Parts bought at more than one store, widest gap first. Each store counts with its latest price, so a general rise over time is not mistaken for a dear store. */
export function priceGaps(limit = 8) {
  const rows = getDb()
    .select({ id: spareParts.id, name: spareParts.name, partBrand: spareParts.partBrand, compatibleVehicle: spareParts.compatibleVehicle, supplierId: buys.supplierId, unitPrice: buys.unitPrice })
    .from(buys).innerJoin(spareParts, eq(spareParts.id, buys.partId)).where(and(isNull(buys.deletedAt), isNull(spareParts.deletedAt))).orderBy(desc(buys.purchasedAt), desc(buys.id)).all();
  const parts = new Map<number, { part: (typeof rows)[number]; latest: Map<number, number> }>();
  for (const r of rows) {
    const p = parts.get(r.id) ?? { part: r, latest: new Map<number, number>() };
    if (!p.latest.has(r.supplierId)) p.latest.set(r.supplierId, r.unitPrice);
    parts.set(r.id, p);
  }
  return [...parts.values()].filter((p) => p.latest.size > 1).map(({ part: { id, name, partBrand, compatibleVehicle }, latest }) => {
    const prices = [...latest.values()];
    return { id, name, partBrand, compatibleVehicle, stores: prices.length, lowest: Math.min(...prices), highest: Math.max(...prices), average: Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) };
  }).filter((g) => g.highest > g.lowest).sort((a, b) => b.highest - b.lowest - (a.highest - a.lowest)).slice(0, limit);
}
