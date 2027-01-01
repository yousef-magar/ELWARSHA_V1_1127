import Database from "better-sqlite3";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { dayStart, today } from "@/lib/dates";
import { visitSchema } from "@/lib/schemas";
import { setupOwner, updateUser, userFromToken } from "@/server/auth/auth";
import { dataDir, handle } from "@/server/db/client";
import { autoBackup, backupsDir, createBackup, expired, listBackups, noteChange } from "@/server/services/backup";
import { getSettings, history, log, recentActivity, saveSettings } from "@/server/services/common";
import { createCustomer, updateCustomer } from "@/server/services/customers";
import { createVehicle } from "@/server/services/vehicles";
import { deleteVisit, fittedOnSameModel, getVisit, saveVisit, setVisitStatus } from "@/server/services/visits";
import { vehicleInstallations } from "@/server/services/installations";

const now = today();
let owner = 0, cust = 0, n = 0;
const car = (brand: string, model: string) => createVehicle({ customerId: cust, brand, model, year: 2015, color: null, plate: `أ ب ج ${++n}`, vin: null, notes: null, currentMileage: 0 }, owner).id;
const input = (vehicleId: number, parts: object[], over = {}) => visitSchema.parse({ vehicleId, visitDate: now, mileage: 1000, complaint: "صوت", status: "completed", labor: [], expenses: [], parts: parts.map((p) => ({ quantity: 1, unitPrice: 900, unitCost: 700, ...p })), ...over });
const last = () => history({}).rows[0];

beforeAll(async () => {
  owner = userFromToken(await setupOwner({ workshopName: "ورشة", name: "المالك", username: "owner", password: "password1" }))!.id;
  cust = createCustomer({ name: "سامي", phone: "01011112222", address: null, occupation: null, notes: null, registeredAt: now }, owner).id;
});

describe("parts fitted on the same model", () => {
  it("suggests the part and who it came from, only across the same make and model", () => {
    const a = car("كيا", "سيراتو"), b = car("كيا", "سيراتو"), other = car("كيا", "ريو");
    const v = saveVisit(null, input(a, [{ name: "كرنك", supplierName: "محل أحمد" }, { name: "فلتر زيت", supplierName: "محل سعد" }]), owner);
    expect(fittedOnSameModel(b, "كرنك")).toMatchObject([{ name: "كرنك", supplier: "محل أحمد", vehicleId: a, unitCost: 70000, times: 1, failed: 0, done: true, sameCar: false }]);
    expect(fittedOnSameModel(b, "")).toHaveLength(2);
    expect(fittedOnSameModel(other, "كرنك")).toEqual([]);
    expect(fittedOnSameModel(a, "كرنك", v.id)).toEqual([]);
    saveVisit(null, input(b, [{ name: "كرنك", supplierName: "أحمد" }], { mileage: 2000 }), owner);
    saveVisit(null, input(b, [{ name: "كرنك", supplierName: "محل سعد" }], { status: "pending", mileage: 3000 }), owner);
    expect(fittedOnSameModel(a, "كرنك").map((f) => [f.supplier, f.times, f.done])).toEqual([["محل سعد", 1, false], ["محل أحمد", 2, true]]);
    saveVisit(null, input(a, [], { mileage: 5000, checks: [{ installationId: vehicleInstallations(a).find((i) => i.partName === "كرنك")!.id, answer: "failed" }] }), owner);
    expect(last().details).toContainEqual({ label: "كرنك", from: null, to: "تعطّلت" });
    expect(fittedOnSameModel(b, "كرنك").find((f) => f.supplier === "محل أحمد")?.failed).toBe(1);
    deleteVisit(v.id, owner);
    expect(fittedOnSameModel(b, "فلتر")).toEqual([]);
  });
});

describe("history", () => {
  it("keeps the old and the new value of every edit", async () => {
    updateCustomer(cust, { name: "سامي", phone: "01099998888", address: "طنطا", occupation: null, notes: null, registeredAt: now }, owner);
    expect(last()).toMatchObject({ user: "المالك", action: "update", details: [{ label: "الهاتف", from: "01011112222", to: "01099998888" }, { label: "العنوان", from: null, to: "طنطا" }] });
    const id = saveVisit(null, input(car("أوبل", "أسترا"), [{ name: "طرمبة", supplierName: "سعد" }], { labor: [{ description: "فك", amount: 100 }], status: "pending" }), owner).id;
    const line = getVisit(id).parts[0].id;
    saveVisit(id, input(getVisit(id).vehicleId, [{ id: line, name: "طرمبة", supplierName: "سعد", unitPrice: 950 }], { labor: [{ description: "فك", amount: 150 }], status: "pending" }), owner);
    const d = last().details!;
    expect(d.map((c) => c.label)).toEqual(["قطعة", "مصنعية", "مصنعية"]);
    expect(d[0].from).toContain("بيع 900");
    expect(d[0].to).toContain("بيع 950");
    expect(d.slice(1)).toEqual([{ label: "مصنعية", from: "فك، 100 ج.م", to: null }, { label: "مصنعية", from: null, to: "فك، 150 ج.م" }]);
    setVisitStatus(id, "completed", owner);
    expect(last().details).toEqual([{ label: "الحالة", from: "قيد الانتظار", to: "تم الإصلاح" }]);
    saveSettings({ ...getSettings(), warnKm: 500 }, owner);
    expect(last()).toMatchObject({ entity: "settings", details: [{ from: "1,000 كم", to: "500 كم" }] });
    await updateUser(owner, { name: "المالك", role: "owner", active: true, password: "new-password" }, owner);
    expect(last().details).toEqual([{ label: "كلمة المرور", from: null, to: "تغيّرت" }]);
    expect(JSON.stringify(history({ entity: "user" }).rows)).not.toContain("new-password");
  });
  it("can be searched by any spelling and filtered", () => {
    expect(history({ q: "اوبل" }).total).toBeGreaterThan(0);
    expect(history({ q: "طنطا" }).total).toBe(1);
    expect(history({ q: "مش موجودة" }).total).toBe(0);
    expect(history({ entity: "customer" }).rows.every((r) => r.entity === "customer")).toBe(true);
    expect(history({ from: now, to: now }).total).toBe(history({}).total);
    expect(history({ to: "2020-01-01" }).total).toBe(0);
    expect(dayStart("2026-01-15")).toBe("2026-01-14T22:00:00.000Z");
    expect(dayStart("2026-07-15")).toBe("2026-07-14T21:00:00.000Z");
  });
});

it("shows older entries in the current wording without editing the log", () => {
  log(owner, "create", "catalog", 1, "إضافة للستة العربيات: جيتور", [{ label: "الأعمال اللي تمت", from: "لسه شغالة", to: "زيت × 1، عمر 6 شهر" }, { label: "ملاحظات", from: null, to: "العميل عايز يرجع بعد شهر" }]);
  const stored = () => handle().sqlite.prepare("select details from activity_log order by id desc limit 1").pluck().get();
  const before = stored();
  expect(history({}).rows[0]).toMatchObject({ summary: "إضافة إلى قائمة السيارات: جيتور", details: [{ label: "الأعمال المنفّذة", from: "ما زالت تعمل", to: "زيت × 1، عمر 6 أشهر" }, { to: "العميل عايز يرجع بعد شهر" }] });
  expect(stored()).toBe(before);
});

describe("automatic backup", () => {
  it("copies only when something changed, and the copy opens with the data in it", async () => {
    writeFileSync(path.join(dataDir(), "uploads", "a.jpg"), "photo");
    const name = (await autoBackup())!;
    const copy = new Database(path.join(backupsDir(), name, "elwarsha.db"), { readonly: true });
    expect(copy.prepare("select phone from customers where id = ?").pluck().get(cust)).toBe("01099998888");
    copy.close();
    expect(readFileSync(path.join(backupsDir(), name, "uploads", "a.jpg"), "utf8")).toBe("photo");
    expect(await autoBackup()).toBeNull();
    expect(last()).toMatchObject({ entity: "backup", user: null });
    expect(recentActivity().some((a) => a.entity === "backup")).toBe(false);
    setVisitStatus(getVisit(3).id, "in_progress", owner);
    expect(await autoBackup()).not.toBeNull();
    setVisitStatus(3, "completed", owner);
    await createBackup(owner);
    expect(await autoBackup()).toBeNull();
    mkdirSync(path.join(backupsDir(), "2020-01-01T00-00-00-000Z-auto")); // a copy cut short
    expect((await listBackups()).map((b) => b.auto)).toEqual([false, true, true]);
  });
  it("waits for quiet, and restarts the wait on every change", async () => {
    const holder = globalThis as unknown as { __elwarshaBackup: { timer?: unknown; since?: number } };
    noteChange();
    const { timer, since } = holder.__elwarshaBackup;
    noteChange();
    expect(holder.__elwarshaBackup.timer).not.toBe(timer);
    expect(holder.__elwarshaBackup.since).toBe(since);
  });
  it("drops only old automatic copies", () => {
    const at = (d: number, h: number) => `2026-${d > 31 ? "02" : "01"}-${String(d > 31 ? d - 31 : d).padStart(2, "0")}T${String(h).padStart(2, "0")}-00-00-000Z`;
    const names = Array.from({ length: 40 }, (_, d) => [8, 12, 16].map((h) => `${at(d + 1, h)}-auto`)).flat();
    const gone = expired([...names, at(1, 9), "my folder"]);
    expect(gone).not.toContain(at(1, 9));
    expect(gone).not.toContain("my folder");
    const kept = names.filter((n) => !gone.includes(n));
    expect(kept.slice(-20)).toEqual(names.slice(-20));
    expect(kept).toContain(`${at(20, 16)}-auto`);
    expect(kept).not.toContain(`${at(20, 12)}-auto`);
    expect(kept).not.toContain(`${at(5, 16)}-auto`);
    expect(readdirSync(backupsDir()).length).toBeGreaterThan(0);
    expect(handle().sqlite.pragma("integrity_check", { simple: true })).toBe("ok");
  });
});
