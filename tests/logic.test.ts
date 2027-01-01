import { beforeAll, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { visitSchema } from "@/lib/schemas";
import { setupOwner, userFromToken } from "@/server/auth/auth";
import { finance, priceGaps } from "@/server/services/analytics";
import { createCustomer } from "@/server/services/customers";
import { partPerformance, reminders, vehicleInstallations } from "@/server/services/installations";
import { addPurchase, createPart } from "@/server/services/parts";
import { createVehicle, getVehicle, updateMileage, updateVehicle } from "@/server/services/vehicles";
import { deleteVisit, getVisit, openVisits, restoreVisit, saveVisit, setVisitStatus } from "@/server/services/visits";

const now = today();
let owner = 0, customerId = 0, a = 0, b = 0;
const carInput = (currentMileage = 0) => ({ customerId, brand: "كيا", model: "سيراتو", year: 2016, color: null, plate: null, vin: null, notes: null, currentMileage });
const car = () => createVehicle(carInput(), owner).id;
const input = (vehicleId: number, ago: number, mileage: number, parts: object[] = [], more: object = {}) =>
  visitSchema.parse({ vehicleId, visitDate: addDays(now, -ago), mileage, complaint: "كشف", status: "completed", confirmMileage: true, labor: [], expenses: [], parts: parts.map((p) => ({ quantity: 1, unitPrice: 100, unitCost: 60, supplierName: "أحمد", ...p })), ...more });
const visit = (...x: Parameters<typeof input>) => saveVisit(null, input(...x), owner).id;
const named = (v: number, name: string) => vehicleInstallations(v).find((i) => i.partName === name)!;
const part = (partBrand: string) => createPart({ name: "طقم فرامل", partBrand, partNumber: null, category: "فرامل", compatibleVehicle: null, lifespanKm: 1000, lifespanMonths: null, notes: null, purchase: { supplierName: "أحمد", unitPrice: 6000, quantity: 1, purchasedAt: addDays(now, -300), notes: null } }, owner).id;

beforeAll(async () => {
  owner = userFromToken(await setupOwner({ workshopName: "ورشة", name: "المالك", username: "owner", password: "password1" }))!.id;
  customerId = createCustomer({ name: "سامي", phone: "01011112222", address: null, occupation: null, notes: null, registeredAt: now }, owner).id;
  a = part("صيني"); b = part("كوري");
});

it("another make of the same part ends the old one and its reminder", () => {
  const v = car();
  visit(v, 100, 1000, [{ name: "طقم فرامل صيني", partId: a, lifespanKm: 1000 }]);
  visit(v, 50, 5000, [{ name: "طقم فرامل كوري", partId: b, lifespanKm: 90000 }]);
  expect(named(v, "طقم فرامل صيني").active).toBe(false);
  expect(named(v, "طقم فرامل كوري").active).toBe(true);
  expect(reminders().filter((r) => r.vehicleId === v)).toEqual([]);
  expect(partPerformance(undefined, a)).toMatchObject([{ fitted: 1, working: 0, ended: 1, averageKm: 4000, averageDays: 50 }]);
});

it("correcting a visit's reading corrects the life of the part that failed in it", () => {
  const v = car();
  visit(v, 90, 1000, [{ name: "سير" }]);
  const checks = [{ installationId: named(v, "سير").id, answer: "failed" }];
  const second = visit(v, 40, 120000, [], { checks });
  saveVisit(second, input(v, 30, 12000), owner);
  expect(named(v, "سير")).toMatchObject({ outcome: "failed", endedMileage: 12000, endedAt: addDays(now, -30) });
  deleteVisit(second, owner);
  expect(named(v, "سير")).toMatchObject({ outcome: null, active: true });
  restoreVisit(second);
  expect(named(v, "سير")).toMatchObject({ outcome: "failed", endedMileage: 12000 });
});

it("reopening or deleting an old visit does not lose what the customer said later", () => {
  const v = car();
  const first = visit(v, 90, 1000, [{ name: "طلمبة" }]);
  visit(v, 40, 9000, [], { checks: [{ installationId: named(v, "طلمبة").id, answer: "failed" }] });
  setVisitStatus(first, "in_progress", owner);
  expect(vehicleInstallations(v)).toEqual([]);
  setVisitStatus(first, "completed", owner);
  expect(named(v, "طلمبة").outcome).toBe("failed");
  deleteVisit(first, owner);
  expect(vehicleInstallations(v)).toEqual([]);
  restoreVisit(first);
  expect(named(v, "طلمبة").outcome).toBe("failed");
  const line = getVisit(first);
  saveVisit(first, { ...input(v, 90, 1000), parts: [] }, owner);
  expect(line.parts).toHaveLength(1);
  expect(vehicleInstallations(v)).toEqual([]);
});

it("the reading never goes back unnoticed", () => {
  const v = car();
  visit(v, 0, 5000);
  expect(() => updateVehicle(v, carInput(4000), owner)).toThrow("تحديث العداد");
  expect(() => updateMileage(v, 4000, true, owner)).toThrow("من الزيارة نفسها");
  expect(getVehicle(v).currentMileage).toBe(5000);
  updateVehicle(v, carInput(6000), owner);
  expect(getVehicle(v).currentMileage).toBe(6000);
  const old = car();
  visit(old, 3, 50000);
  updateMileage(old, 5000, true, owner);
  expect(getVehicle(old).currentMileage).toBe(5000);
});

it("dates in the future are refused", () => {
  const v = car();
  expect(() => input(v, -1, 100)).toThrow("بعد تاريخ اليوم");
  expect(input(v, 0, 100).visitDate).toBe(now);
});

it("stores are compared by their latest price, not by old against new", () => {
  const p = part("ياباني");
  const buy = (supplierName: string, unitPrice: number, ago: number) => addPurchase(p, { supplierName, unitPrice, quantity: 1, purchasedAt: addDays(now, -ago), notes: null }, owner);
  buy("أحمد", 30000, 5); buy("سعد", 28000, 4);
  expect(priceGaps().find((g) => g.id === p)).toMatchObject({ lowest: 28000, highest: 30000, average: 29000, stores: 2 });
});

it("profit follows the visit through every change", () => {
  const v = car(), from = addDays(now, -200), at = addDays(now, -200);
  const f = () => { const { visits, revenue, profit } = finance(from, at); return [visits, revenue, profit]; };
  const id = visit(v, 200, 10, [{ name: "فلتر", quantity: 2.5, unitPrice: 33.33, unitCost: 20 }], { labor: [{ description: "تركيب", amount: 50 }], expenses: [{ description: "نقل", amount: 15 }] });
  expect(getVisit(id).total).toBe(8333 + 5000 + 1500);
  expect(f()).toEqual([1, 14833, 14833 - 5000 - 1500]);
  setVisitStatus(id, "pending", owner); expect(f()).toEqual([0, 0, 0]);
  setVisitStatus(id, "delivered", owner); expect(f()[0]).toBe(1);
  deleteVisit(id, owner); expect(f()).toEqual([0, 0, 0]);
  restoreVisit(id); expect(f()).toEqual([1, 14833, 8333]);
});

it("every open visit can be picked, not just the first page", () => {
  const v = car();
  for (let i = 0; i < 25; i++) visit(v, 1, 100, [], { status: "pending" });
  expect(openVisits().filter((x) => x.vehicleId === v)).toHaveLength(25);
});
