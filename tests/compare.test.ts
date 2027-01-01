import { expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { visitSchema } from "@/lib/schemas";
import { setupOwner, userFromToken } from "@/server/auth/auth";
import { compareParts, telling } from "@/server/services/compare";
import { createCustomer } from "@/server/services/customers";
import { createPart } from "@/server/services/parts";
import { createVehicle } from "@/server/services/vehicles";
import { deleteVisit, saveVisit } from "@/server/services/visits";

const now = today();
it("new parts never pull an average down", () => {
  const of = (items: [number, "failed" | "running"][]) => telling(items.map(([km, why]) => ({ km, why }))).map((i) => i.km);
  expect(of([[5000, "failed"], [100, "running"], [9000, "running"]])).toEqual([5000, 9000]);
  expect(of([[12000, "running"], [300, "running"], [7000, "running"]])).toEqual([12000, 7000]);
  expect(of([[0, "running"]])).toEqual([0]);
});

it("another make fitted later ends the first, typed names join their kind, and other models and years stay out", async () => {
  const owner = userFromToken(await setupOwner({ workshopName: "ورشة", name: "المالك", username: "owner", password: "password1" }))!.id;
  const customerId = createCustomer({ name: "سامي", phone: "01011112222", address: null, occupation: null, notes: null, registeredAt: now }, owner).id;
  const car = (model: string, year: number) => createVehicle({ customerId, brand: "ميتسوبيشي", model, year, color: null, plate: null, vin: null, notes: null, currentMileage: 0 }, owner).id;
  const fit = (vehicleId: number, ago: number, mileage: number, p: object) => saveVisit(null, visitSchema.parse({ vehicleId, visitDate: addDays(now, -ago), mileage, complaint: "خبط", status: "completed", confirmMileage: true, labor: [], expenses: [], parts: [{ quantity: 1, unitPrice: 10, unitCost: 5, ...p }] }), owner).id;
  const part = (partBrand: string | null, name = "كرنك") => createPart({ name, partBrand, partNumber: null, category: "موتور", compatibleVehicle: null, lifespanKm: null, lifespanMonths: null, notes: null, purchase: { supplierName: "أحمد", unitPrice: 500, quantity: 1, purchasedAt: now, notes: null } }, owner).id;
  const kia = part("كوري"), sensor = part(null, "حساس كرنك");
  const a = car("لانسر شارك", 2020), b = car("لانسر شارك", 2018), other = car("لانسر", 2020);
  fit(a, 90, 1000, { name: "كرنك كوري", partId: kia, supplierName: "أحمد" });
  const second = fit(a, 60, 3000, { name: "كرنك أصلي", supplierName: "سعد" });
  fit(a, 50, 3500, { name: "حساس كرنك", partId: sensor, supplierName: "سعد" });
  fit(b, 30, 5000, { name: "كرنك كوري", partId: kia, supplierName: "سعد" });
  fit(other, 30, 5000, { name: "كرنك كوري", partId: kia, supplierName: "أحمد" });
  const shark = "ميتسوبيشي|لانسر شارك";
  const all = compareParts({ car: shark, part: "كرنك" });
  expect(all.cars).toBe(2);
  expect(all.groups.map((g) => [g.supplier, g.type]).sort()).toEqual([["أحمد", "كوري"], ["سعد", "أصلي"], ["سعد", "كوري"]].sort());
  expect(all.groups.find((g) => g.supplier === "أحمد")!.items).toMatchObject([{ km: 2000, days: 30, why: "changed_here" }]);
  expect(compareParts({ car: shark, part: "كرنك", year: 2018 }).groups).toHaveLength(1);
  deleteVisit(second, owner);
  expect(compareParts({ car: shark, part: "كرنك" }).groups.find((g) => g.supplier === "أحمد")!.items[0].why).toBe("running");
});
