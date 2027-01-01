import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, expect, it } from "vitest";
import { setupOwner, userFromToken } from "@/server/auth/auth";
import { dataDir, handle } from "@/server/db/client";
import { trash } from "@/server/services/admin";
import { dashboard, priceGaps } from "@/server/services/analytics";
import { autoBackup, backupsDir, createBackup, listBackups } from "@/server/services/backup";
import { compareParts } from "@/server/services/compare";
import { getSettings, history } from "@/server/services/common";
import { partPerformance, reminders } from "@/server/services/installations";
import { listInvoices } from "@/server/services/invoices";
import { resetAll } from "@/server/services/reset";
import { fittedOnSameModel, listVisits, vehicleReview } from "@/server/services/visits";
import { relatedHistory } from "@/lib/faults";
import { resetSchema } from "@/lib/schemas";
import { fillDemo } from "../scripts/demo/fill";

let owner = 0;
let token = "";
let demo: Awaited<ReturnType<typeof fillDemo>>;
const n = (t: string) => handle().sqlite.prepare(`select count(*) from ${t}`).pluck().get() as number;
beforeAll(async () => {
  token = await setupOwner({ workshopName: "ورشة الشرح", name: "المالك", username: "owner", password: "password1" });
  owner = userFromToken(token)!.id;
  demo = await fillDemo(owner);
}, 30_000);

it("demo data gives every section something to show", async () => {
  const d = dashboard();
  expect(d.counts).toMatchObject({ customers: 12, vehicles: 21, visitsToday: 3, active: 5 });
  expect(d.months.filter((m) => m.revenue > 0).length).toBeGreaterThanOrEqual(5);
  for (const s of ["pending", "in_progress", "waiting_parts", "delivered"]) expect(listVisits({ status: s }).total, s).toBeGreaterThan(0);
  const states = reminders().map((r) => r.life.state);
  expect(states).toContain("due");
  expect(states).toContain("soon");
  expect(listInvoices({}).rows.filter((i) => i.uploadId)).toHaveLength(2);
  expect(priceGaps().length).toBeGreaterThan(4);
  expect(partPerformance().filter((p) => p.early > 0).map((p) => p.supplier).sort()).toEqual(["محل أبو كريم", "محل أبو كريم", "محل الأمانة", "محل الأمانة", "مركز الشرق"].sort());
  expect(fittedOnSameModel(demo.cars.ceratoB, "كرنك")).toMatchObject([{ supplier: "محل النور لقطع الغيار", failed: 0 }, { supplier: "محل الأمانة", failed: 1 }]);
  const r = vehicleReview(demo.cars.lancer);
  expect(relatedHistory("صوت في الفرامل", r.visits, r.installed).visits).toHaveLength(2);
  expect(trash().map((t) => t.entity).sort()).toEqual(["customer", "part", "vehicle", "visit"]);
  expect(new Set(history({}).rows.map((h) => h.action)).size).toBeGreaterThan(3);
  await expect(fillDemo(owner)).rejects.toThrow("موجودة");
});

it("compares one part across suppliers on the same model", () => {
  const r = compareParts({ car: "ميتسوبيشي|لانسر شارك" });
  expect(r).toMatchObject({ kindName: "كرنك", cars: 10 });
  expect(r.groups.map((g) => [g.supplier, g.type, g.fitted, g.failed])).toEqual([
    ["محل النور لقطع الغيار", "أصلي ياباني", 9, 0], ["مركز الشرق", "كوري", 2, 1], ["محل الأمانة", "تايواني", 2, 2], ["محل أبو كريم", "صيني", 3, 3],
  ].sort((a, b) => r.groups.findIndex((g) => g.supplier === a[0]) - r.groups.findIndex((g) => g.supplier === b[0])));
  const cheap = r.groups.find((g) => g.supplier === "محل أبو كريم")!;
  expect(cheap.items.map((i) => [i.days, i.km, i.why])).toEqual([[80, 3600, "failed"], [45, 2700, "failed"], [30, 2010, "failed"]]);
  expect(r.groups.at(-1)).toBe(cheap);
  expect(r.groups.find((g) => g.supplier === "مركز الشرق")!.items.find((i) => i.why === "failed")).toMatchObject({ days: 365, km: 10220 });
  expect(r.open).toBeNull();
  // The failed one got further than the new one has so far; that must not make it the winner.
  const cerato = compareParts({ car: "كيا|سيراتو", part: "كرنك" });
  expect(cerato).toMatchObject({ cars: 1 });
  expect(cerato.groups[0].failed).toBe(1);
  expect(cerato.groups.find((g) => g.key === cerato.open)?.supplier).toBe("محل النور لقطع الغيار");
  expect(compareParts({}).car).toBe("ميتسوبيشي|لانسر شارك");
  expect(compareParts({ car: "مش|موجودة" }).groups).toEqual([]);
});

it("the reset needs the typed word and an answer about backups", () => {
  expect(resetSchema.safeParse({ confirm: "امسح" }).success).toBe(false);
  expect(resetSchema.safeParse({ confirm: "", deleteBackups: false }).success).toBe(false);
  expect(resetSchema.safeParse({ confirm: " امسح ", deleteBackups: true }).success).toBe(true);
});

it("reset keeps the backups, and adds one, when asked to", async () => {
  await createBackup(owner);
  const before = (await listBackups()).length;
  await resetAll(false, owner);
  expect(await listBackups()).toHaveLength(before + 1);
  for (const t of ["customers", "vehicles", "maintenance_visits", "spare_parts", "suppliers", "purchase_invoices", "uploads", "part_checks", "vehicle_catalog"]) expect(n(t), t).toBe(0);
  expect(readdirSync(path.join(dataDir(), "uploads"))).toEqual([]);
  expect(readdirSync(path.join(backupsDir(), (await listBackups())[0].name, "uploads"))).toHaveLength(2);
  expect(userFromToken(token)?.id).toBe(owner);
  expect(getSettings().workshopName).toBe("ورشة الشرح");
  expect(history({}).rows.map((r) => r.summary)).toEqual(["إعادة تعيين البرنامج مع الاحتفاظ بالنسخ الاحتياطية"]);
});

it("reset removes every backup when asked to, and the app keeps working", async () => {
  const again = await fillDemo(owner);
  expect(again.cars.ceratoA).toBe(1);
  await createBackup(owner);
  await autoBackup();
  const { mkdirSync } = await import("node:fs");
  mkdirSync(path.join(backupsDir(), "صور خاصة"));
  const { removed } = await resetAll(true, owner);
  expect(removed).toBeGreaterThan(1);
  expect(await listBackups()).toEqual([]);
  expect(existsSync(path.join(backupsDir(), "صور خاصة"))).toBe(true);
  expect(n("customers")).toBe(0);
  expect(await autoBackup()).not.toBeNull();
  expect(handle().sqlite.pragma("integrity_check", { simple: true })).toBe("ok");
}, 30_000);
