import "server-only";
import { daysBetween, today } from "@/lib/dates";
import { normalize } from "@/lib/text";
import { getDb } from "../db/client";
import { spareParts } from "../db/schema";
import { fittings } from "./installations";

export type Ending = "failed" | "replaced" | "changed_here" | "running" | "untracked";
const CAR = (v: { brand: string; model: string }) => `${normalize(v.brand)}|${normalize(v.model)}`;

/** Every fitted part with what kind it is and how far it got. */
function lives() {
  const catalog = new Map(getDb().select({ id: spareParts.id, name: spareParts.name, brand: spareParts.partBrand, number: spareParts.partNumber }).from(spareParts).all().map((p) => [p.id, p]));
  const names = new Map([...catalog.values()].map((p) => [normalize(p.name), p.name]));
  const known = [...names.keys()].sort((a, b) => b.length - a.length);
  const rows = fittings().map((r) => {
    const p = r.partId ? catalog.get(r.partId) : undefined;
    const typed = normalize(r.partName);
    // "كرنك كوري" typed by hand is a كرنك whose kind is كوري.
    const kind = p ? normalize(p.name) : known.find((k) => typed === k || typed.startsWith(`${k} `)) ?? typed;
    const label = p ? p.brand : r.partName.trim().split(/\s+/).slice(kind.split(" ").length).join(" ");
    return { ...r, kind, kindName: names.get(kind) ?? r.partName, type: label || null, number: p?.number ?? null, car: CAR(r.vehicle) };
  });
  const now = today();
  return rows.map((r) => {
    // The same kind of part fitted on the same car at a later visit ends this one, whatever its make.
    const next = rows.filter((o) => o.vehicleId === r.vehicleId && o.kind === r.kind && o.id !== r.id && (o.visitId === null || o.visitId !== r.visitId) && (o.installedAt > r.installedAt || (o.installedAt === r.installedAt && o.installedMileage > r.installedMileage)))
      .sort((a, b) => a.installedAt.localeCompare(b.installedAt) || a.installedMileage - b.installedMileage)[0];
    const end: { why: Ending; at: string; km: number } = r.endedAt ? { why: r.outcome ?? "replaced", at: r.endedAt, km: r.endedMileage ?? r.installedMileage }
      : next ? { why: "changed_here", at: next.installedAt, km: next.installedMileage }
      : { why: r.closedAt ? "untracked" : "running", at: now, km: r.vehicle.currentMileage };
    return { ...r, why: end.why, endedOn: end.at, km: Math.max(0, end.km - r.installedMileage), days: Math.max(0, daysBetween(r.installedAt, end.at)) };
  });
}
type Life = ReturnType<typeof lives>[number];

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const sourceKey = (r: Life) => `${r.supplierId ?? ""}|${normalize(r.type)}|${normalize(r.number)}`;
/**
 * The fittings a fair average can use: all that ended, plus those still running that already got as far.
 * A part fitted last week says nothing yet, and must not pull a good supplier down.
 */
export function telling<T extends { km: number; why: Ending }>(items: T[]) {
  const over = items.filter((i) => i.why !== "running");
  const enough = over.length ? mean(over.map((i) => i.km))! : Math.max(...items.map((i) => i.km)) / 2;
  return items.filter((i) => i.why !== "running" || i.km >= enough);
}
function tally<K extends string>(rows: Life[], key: (r: Life) => K) {
  const m = new Map<K, Life[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return m;
}
const sources = (rows: Life[]) => new Set(rows.map(sourceKey)).size;

/**
 * One kind of part on one model of car: each supplier and make side by side, by how long it lasted.
 */
export function compareParts(want: { car?: string; year?: number; part?: string }) {
  const all = lives().filter((r) => r.why !== "untracked");
  const most = (m: Map<string, Life[]>) => [...m].sort((a, b) => sources(b[1]) - sources(a[1]) || b[1].length - a[1].length);
  const pairs = most(tally(all.filter((r) => (!want.car || r.car === want.car) && (!want.part || r.kind === want.part)), (r) => `${r.car}\n${r.kind}`));
  const first = pairs[0]?.[1][0];
  const car = want.car ?? first?.car ?? "";
  const onCar = all.filter((r) => r.car === car);
  const onYear = want.year ? onCar.filter((r) => r.vehicle.year === want.year) : onCar;
  const parts = most(tally(onYear, (r) => r.kind));
  const part = parts.some(([k]) => k === want.part) ? want.part! : parts[0]?.[0] ?? "";
  const rows = onYear.filter((r) => r.kind === part);

  const groups = [...tally(rows, sourceKey)].map(([key, items]) => {
    const over = items.filter((i) => i.why !== "running");
    const averageCost = mean(items.flatMap((i) => (i.unitCost === null ? [] : [i.unitCost])));
    const counted = telling(items);
    const averageKm = mean(counted.map((i) => i.km))!;
    return {
      key, supplierId: items[0].supplierId, supplier: items[0].supplier, type: items[0].type, number: items[0].number, partId: items[0].partId, fitted: items.length, running: items.length - over.length, failed: items.filter((i) => i.why === "failed").length, ended: over.length,
      averageKm, averageDays: mean(counted.map((i) => i.days))!, tooNew: items.length - counted.length, averageCost, costPer1000: averageCost && averageKm >= 500 ? Math.round((averageCost * 1000) / averageKm / 100) * 100 : null,
      items: items.sort((a, b) => b.km - a.km).map((i) => ({ id: i.id, visitId: i.visitId, vehicleId: i.vehicleId, customer: i.customer, year: i.vehicle.year, plate: i.vehicle.plate, installedAt: i.installedAt, endedOn: i.endedOn, km: i.km, days: i.days, why: i.why, counted: counted.includes(i) })),
    };
  }).sort((a, b) => b.averageKm - a.averageKm || b.averageDays - a.averageDays);

  // Something still running with no failure yet, but not as far along, could still turn out better: no winner until it gets there.
  const open = groups.slice(1).find((g) => !g.ended) ?? null;
  return {
    open: open?.key ?? null, car, part, year: want.year, kindName: rows[0]?.kindName ?? "", carName: onCar[0] ? `${onCar[0].vehicle.brand} ${onCar[0].vehicle.model}` : "", cars: new Set(rows.map((r) => r.vehicleId)).size, groups,
    options: {
      cars: [...tally(all, (r) => r.car)].map(([value, r]) => ({ value, label: `${r[0].vehicle.brand} ${r[0].vehicle.model} (${new Set(r.map((x) => x.vehicleId)).size})` })).sort((a, b) => a.label.localeCompare(b.label, "ar")),
      years: [...new Set(onCar.map((r) => r.vehicle.year).filter((y) => y !== null))].sort((a, b) => b - a),
      parts: parts.map(([value, r]) => ({ value, label: `${r[0].kindName} (${r.length})` })),
    },
  };
}
export type PartComparison = ReturnType<typeof compareParts>;
/** Key the comparison page uses for a part's name. */
export const partKind = (name: string) => normalize(name);
