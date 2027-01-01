import { beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { invoiceSchema, visitSchema } from "@/lib/schemas";
import { createUser, login, setupOwner, updateUser, userFromToken } from "@/server/auth/auth";
import { restore, trash } from "@/server/services/admin";
import { dashboard, finance } from "@/server/services/analytics";
import { createCustomer, deleteCustomer, listCustomers } from "@/server/services/customers";
import { reminders, updateInstallation, vehicleInstallations } from "@/server/services/installations";
import { deleteInvoice, getInvoice, restoreInvoice, saveInvoice } from "@/server/services/invoices";
import { createPart, listParts, partProfile, searchParts } from "@/server/services/parts";
import { listSuppliers } from "@/server/services/suppliers";
import { createVehicle, deleteVehicle, getVehicle, listVehicles, updateMileage } from "@/server/services/vehicles";
import { addToCatalog, customCatalog } from "@/server/services/catalog";
import { partPerformance } from "@/server/services/installations";
import { addLabor, deleteVisit, getVisit, restoreVisit, saveVisit, setVisitStatus, vehicleReview } from "@/server/services/visits";

const now = today();
const ago = (n: number) => addDays(now, -n);
let owner = 0;
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as { code: string }).code; } return "no error"; };
let phone = 1000000;
const customer = (name = "عميل") => createCustomer({ name, phone: `0101${phone++}`, address: null, occupation: null, notes: null, registeredAt: now }, owner);
const vehicle = (customerId: number, currentMileage = 0, plate: string | null = null) =>
  createVehicle({ customerId, brand: "ميتسوبيشي", model: "لانسر", year: 2017, color: null, plate, vin: null, notes: null, currentMileage }, owner);
const visit = (vehicleId: number, over: Record<string, unknown> = {}) =>
  visitSchema.parse({ vehicleId, visitDate: now, mileage: 1000, complaint: "صوت", status: "completed", labor: [], expenses: [], ...over, parts: ((over.parts ?? []) as object[]).map((p) => ({ supplierName: "أحمد", ...p })) });
const invoice = (over: Record<string, unknown> = {}) =>
  invoiceSchema.parse({ supplierName: "أحمد", invoiceDate: now, source: "manual", confirmed: true, items: [{ name: "فلتر زيت", compatibleVehicle: "لانسر", quantity: 2, unitPrice: 350 }], ...over });

beforeAll(async () => {
  owner = userFromToken(await setupOwner({ workshopName: "ورشة", name: "المالك", username: "owner", password: "password1" }))!.id;
});

describe("auth", () => {
  it("setup runs once, bad logins fail, deactivation ends sessions, last owner is protected", async () => {
    await expect(setupOwner({ workshopName: "x", name: "x", username: "xxx", password: "password1" })).rejects.toMatchObject({ code: "ALREADY_SETUP" });
    await expect(login("owner", "wrong")).rejects.toMatchObject({ code: "BAD_LOGIN" });
    const { id } = await createUser({ name: "فني", username: "tech", password: "password1", role: "staff" }, owner);
    const token = await login("tech", "password1");
    expect(userFromToken(token)?.role).toBe("staff");
    await updateUser(id, { name: "فني", role: "staff", active: false }, owner);
    expect(userFromToken(token)).toBeNull();
    await expect(updateUser(owner, { name: "x", role: "staff", active: true }, owner)).rejects.toMatchObject({ code: "LAST_OWNER" });
  });
  it("locks after repeated failures", async () => {
    for (let i = 0; i < 8; i++) await expect(login("ghost", "x")).rejects.toMatchObject({ code: "BAD_LOGIN" });
    await expect(login("ghost", "x")).rejects.toMatchObject({ code: "LOCKED" });
  });
});

describe("customers and vehicles", () => {
  it("searches across spelling variants, phones and plates", () => {
    const c = customer("أحمد مصطفى");
    vehicle(c.id, 0, "أ ب ج 1234");
    expect(listCustomers({ q: "احمد مصطفي" }).total).toBe(1);
    expect(listCustomers({ q: `+20${c.phone.slice(1)}` }).total).toBe(1);
    expect(listVehicles({ q: "ابج1234" }).total).toBe(1);
    expect(listVehicles({ q: "لانسر احمد" }).total).toBe(1);
    expect(listVehicles({ q: "%" }).total).toBe(0);
  });
  it("blocks duplicate phones and deletes that would orphan history; restores from trash", () => {
    const c = customer();
    expect(code(() => createCustomer({ ...c, name: "تاني" }, owner))).toBe("DUPLICATE_PHONE");
    const v = vehicle(c.id);
    expect(code(() => deleteCustomer(c.id, owner))).toBe("HAS_VEHICLES");
    const s = saveVisit(null, visit(v.id), owner);
    expect(code(() => deleteVehicle(v.id, owner))).toBe("HAS_VISITS");
    deleteVisit(s.id, owner);
    deleteVehicle(v.id, owner);
    deleteCustomer(c.id, owner);
    expect(code(() => restore("vehicle", v.id, owner))).toBe("PARENT_DELETED");
    restore("customer", c.id, owner);
    restore("vehicle", v.id, owner);
    expect(getVehicle(v.id).id).toBe(v.id);
    expect(trash().some((t) => t.entity === "visit" && t.id === s.id)).toBe(true);
  });
});

describe("mileage", () => {
  it("backdated visits don't lower the odometer, and contradictions need an OK", () => {
    const v = vehicle(customer().id, 50000);
    saveVisit(null, visit(v.id, { visitDate: ago(100), mileage: 40000 }), owner);
    expect(getVehicle(v.id).currentMileage).toBe(50000);
    expect(code(() => saveVisit(null, visit(v.id, { visitDate: ago(50), mileage: 39000 }), owner))).toBe("MILEAGE_CHECK");
    expect(code(() => saveVisit(null, visit(v.id, { visitDate: ago(50), mileage: 60000 }), owner))).toBe("MILEAGE_CHECK");
    const s = saveVisit(null, visit(v.id, { mileage: 52000 }), owner);
    expect(getVehicle(v.id).currentMileage).toBe(52000);
    expect(code(() => updateMileage(v.id, 100, false, owner))).toBe("MILEAGE_CHECK");
    deleteVisit(s.id, owner);
    expect(getVehicle(v.id).currentMileage).toBe(50000);
    restoreVisit(s.id);
    expect(getVehicle(v.id).currentMileage).toBe(52000);
  });
});

describe("visits", () => {
  it("computes totals server-side and keeps line identity across edits", () => {
    const v = vehicle(customer().id);
    const s = saveVisit(null, visit(v.id, { status: "in_progress", parts: [{ name: "تيل", quantity: 1, unitPrice: 900, unitCost: 700 }, { name: "فلتر", quantity: 2, unitPrice: 100, unitCost: 80 }], labor: [{ description: "فك", amount: 500 }], expenses: [{ description: "ونش", amount: 50 }] }), owner);
    expect(s).toMatchObject({ partsTotal: 110000, partsCost: 86000, laborTotal: 50000, expensesTotal: 5000, total: 165000 });
    const [pads] = getVisit(s.id).parts;
    saveVisit(s.id, visit(v.id, { status: "in_progress", parts: [{ id: pads.id, name: "تيل", quantity: 1, unitPrice: 1000, unitCost: 700 }] }), owner);
    expect(getVisit(s.id).parts.map((p) => p.id)).toEqual([pads.id]);
    addLabor(s.id, { description: "تركيب", amount: 20000 }, owner);
    expect(getVisit(s.id)).toMatchObject({ total: 120000, laborTotal: 20000 });
    setVisitStatus(s.id, "delivered", owner);
    expect(code(() => addLabor(s.id, { description: "x", amount: 1 }, owner))).toBe("VISIT_CLOSED");
  });
  it("only finished visits earn revenue", () => {
    const v = vehicle(customer().id);
    const before = finance(now, now).revenue;
    const s = saveVisit(null, visit(v.id, { status: "pending", labor: [{ description: "x", amount: 100 }] }), owner);
    expect(finance(now, now).revenue).toBe(before);
    setVisitStatus(s.id, "completed", owner);
    expect(finance(now, now).revenue).toBe(before + 10000);
  });
});

describe("lifespan tracking", () => {
  it("installs on completion, reminds when near, retires on replacement, reverses on delete", () => {
    const v = vehicle(customer().id);
    const pads = { name: "طقم تيل فرامل", quantity: 1, unitPrice: 900, unitCost: 700, lifespanKm: 20000 };
    const s = saveVisit(null, visit(v.id, { visitDate: ago(200), mileage: 80000, status: "in_progress", parts: [pads], confirmMileage: true }), owner);
    expect(vehicleInstallations(v.id)).toHaveLength(0);
    setVisitStatus(s.id, "completed", owner);
    expect(vehicleInstallations(v.id)).toHaveLength(1);
    const due = () => reminders().filter((r) => r.vehicleId === v.id);
    updateMileage(v.id, 90000, true, owner);
    expect(due()).toHaveLength(0);
    updateMileage(v.id, 99500, true, owner);
    expect(due()[0].life).toMatchObject({ state: "soon", remainingKm: 500 });
    const s2 = saveVisit(null, visit(v.id, { mileage: 99600, parts: [pads] }), owner);
    expect(due()).toHaveLength(0);
    expect(vehicleInstallations(v.id).map((i) => i.active)).toEqual([true, false]);
    deleteVisit(s2.id, owner);
    expect(vehicleInstallations(v.id).map((i) => i.active)).toEqual([true]);
    const [i] = vehicleInstallations(v.id);
    updateInstallation(i.id, { lifespanKm: 40000, lifespanMonths: null, closed: false }, owner);
    setVisitStatus(s.id, "delivered", owner);
    expect(vehicleInstallations(v.id)[0].lifespanKm).toBe(40000);
  });
});

describe("purchases and price history", () => {
  it("keeps old prices, updates the current one, and separates brands", () => {
    const base = { name: "فلتر هواء", partNumber: null, category: "فلاتر", compatibleVehicle: "لانسر", lifespanKm: null, lifespanMonths: null, notes: null };
    const buy = (partBrand: string | null, supplierName: string, unitPrice: number, purchasedAt: string) =>
      createPart({ ...base, partBrand, purchase: { supplierName, unitPrice, quantity: 1, purchasedAt, notes: null } }, owner);
    const a = buy(null, "محل أحمد", 35000, ago(30));
    expect(buy(null, "محمد", 32000, ago(10)).id).toBe(a.id);
    buy(null, "احمد", 30000, ago(60));
    expect(buy("بوش", "محمد", 99000, now).id).not.toBe(a.id);
    const p = partProfile(a.id);
    expect(p.part.currentPrice).toBe(32000);
    expect(p.purchases.map((x) => x.unitPrice)).toEqual([32000, 35000, 30000]);
    expect(p.prices!.bySupplier).toHaveLength(2);
    expect(p.prices!.highest.unitPrice).toBe(35000);
  });
  it("invoice save, edit, delete and restore keep history consistent", () => {
    const i = saveInvoice(null, invoice({ statedTotal: 800 }), owner);
    expect(i).toMatchObject({ itemsTotal: 70000, statedTotal: 80000 });
    const partId = getInvoice(i.id).items[0].partId;
    const prices = () => partProfile(partId).purchases.map((p) => p.unitPrice);
    saveInvoice(i.id, invoice({ items: [{ partId, name: "فلتر زيت", quantity: 2, unitPrice: 360 }] }), owner);
    expect(prices()).toEqual([36000]);
    saveInvoice(null, invoice({ supplierName: "محمد", items: [{ name: "فلتر زيت", compatibleVehicle: "لانسر", quantity: 1, unitPrice: 320 }] }), owner);
    expect(prices()).toEqual([32000, 36000]);
    deleteInvoice(i.id, owner);
    expect(prices()).toEqual([32000]);
    restoreInvoice(i.id);
    expect(prices()).toEqual([32000, 36000]);
    expect(listParts({ q: "فلتر زيت" }).total).toBe(1);
  });
  it("a failed save leaves nothing behind", () => {
    const before = listParts({}).total;
    expect(code(() => saveInvoice(null, invoice({ items: [{ name: "قطعة جديدة خالص", quantity: 1, unitPrice: 1 }, { partId: 99999, name: "x", quantity: 1, unitPrice: 1 }] }), owner))).toBe("NOT_FOUND");
    expect(listParts({}).total).toBe(before);
  });
});

it("dashboard reads real rows", () => {
  const d = dashboard();
  expect(d.counts.customers).toBe(listCustomers({}).total);
  expect(d.months).toHaveLength(6);
  expect(d.days).toHaveLength(14);
  expect(d.month.profit).toBe(d.month.revenue - d.month.partsCost - d.month.expenses);
});

describe("where parts come from and how long they last", () => {
  const pads = { name: "تيل اختبار", quantity: 1, unitPrice: 900, unitCost: 700, lifespanKm: 20000 };
  const line = (o: object) => visitSchema.safeParse({ vehicleId: 1, visitDate: now, mileage: 1, complaint: "x", status: "pending", labor: [], expenses: [], parts: [{ name: "فلتر", quantity: 1, unitPrice: 1, unitCost: 1, ...o }] });

  it("a part line must say who it came from", () => {
    expect(line({}).success).toBe(false);
    expect(line({ supplierName: "  " }).success).toBe(false);
    expect(line({ supplierName: "محل سيد" }).success).toBe(true);
  });
  it("older lines without a supplier still accept status changes and labor", () => {
    const v = vehicle(customer().id);
    const base = visit(v.id, { status: "in_progress" });
    const s = saveVisit(null, { ...base, parts: [{ ...visit(v.id, { parts: [pads] }).parts[0], supplierName: null }] }, owner);
    addLabor(s.id, { description: "فك", amount: 100 }, owner);
    setVisitStatus(s.id, "completed", owner);
    expect(getVisit(s.id).parts[0].supplier).toBeNull();
    expect(vehicleReview(v.id).installed).toMatchObject([{ partName: "تيل اختبار", supplier: null }]);
  });
  it("the customer's answer ends the part, scores the supplier, and follows the visit when deleted or restored", () => {
    const v = vehicle(customer().id);
    const fit = (supplierName: string) => visit(v.id, { visitDate: ago(100), mileage: 10000, parts: [{ ...pads, supplierName }], confirmMileage: true });
    const a = saveVisit(null, fit("محل سيد"), owner);
    const [p] = vehicleReview(v.id).installed;
    expect(p).toMatchObject({ visitId: a.id, unitCost: 70000, lastCheck: null });

    saveVisit(null, visit(v.id, { visitDate: ago(50), mileage: 12000, confirmMileage: true, checks: [{ installationId: p.id, answer: "working" }] }), owner);
    expect(vehicleReview(v.id).installed[0].lastCheck).toMatchObject({ answer: "working", mileage: 12000 });

    const b = saveVisit(null, visit(v.id, { mileage: 15000, checks: [{ installationId: p.id, answer: "failed" }] }), owner);
    const score = () => partPerformance().find((x) => x.part === pads.name && x.supplierId === getVisit(a.id).parts[0].supplierId);
    expect(vehicleReview(v.id).installed).toHaveLength(0);
    expect(score()).toMatchObject({ fitted: 1, ended: 1, early: 1, averageKm: 5000, averageDays: 100, averageCost: 70000 });
    // Re-saving the old visit must not bring the part back.
    saveVisit(a.id, visit(v.id, { visitDate: ago(100), mileage: 10000, confirmMileage: true, parts: [{ ...pads, id: getVisit(a.id).parts[0].id, supplierName: "محل سيد" }] }), owner);
    expect(vehicleReview(v.id).installed).toHaveLength(0);
    expect(code(() => saveVisit(null, visit(v.id, { mileage: 15000, checks: [{ installationId: p.id, answer: "working" }] }), owner))).toBe("ALREADY_CLOSED");

    deleteVisit(b.id, owner);
    expect(vehicleReview(v.id).installed).toHaveLength(1);
    restoreVisit(b.id);
    expect(vehicleReview(v.id).installed).toHaveLength(0);
  });
  it("answers only apply to parts on the same car", () => {
    const c = customer();
    const one = vehicle(c.id), two = vehicle(c.id);
    saveVisit(null, visit(one.id, { parts: [pads] }), owner);
    const [p] = vehicleReview(one.id).installed;
    expect(code(() => saveVisit(null, visit(two.id, { checks: [{ installationId: p.id, answer: "failed" }] }), owner))).toBe("NOT_FOUND");
  });
});

it("brands and models can be added once, and known spellings reuse the list", () => {
  expect(addToCatalog({ brand: "toyota", model: "corolla" }, owner)).toEqual({ brand: "تويوتا", model: "كورولا" });
  expect(addToCatalog({ brand: "جيتور", model: "X70" }, owner)).toEqual({ brand: "جيتور", model: "X70" });
  addToCatalog({ brand: "جيتور", model: "x70" }, owner);
  expect(customCatalog().filter((c) => c.brand === "جيتور").map((c) => c.model).sort()).toEqual(["", "X70"]);
});

it("counts shown in lists belong to their own row", () => {
  // Spare rows first, so ids in different tables cannot line up by luck.
  const one = customer("عداد واحد"), two = customer("عداد اتنين");
  const v = vehicle(two.id);
  vehicle(two.id);
  saveVisit(null, visit(v.id), owner);
  const row = (q: string) => listCustomers({ q }).rows[0];
  expect(row("عداد واحد")).toMatchObject({ vehicles: 0, visits: 0, lastVisit: null, id: one.id });
  expect(row("عداد اتنين")).toMatchObject({ vehicles: 2, visits: 1, lastVisit: now });
  expect(listVehicles({ q: "عداد اتنين" }).rows.map((r) => r.visits).sort()).toEqual([0, 1]);

  const base = { partBrand: null, partNumber: null, category: "أخرى", compatibleVehicle: null, lifespanKm: null, lifespanMonths: null, notes: null };
  const buy = (supplierName: string, unitPrice: number) => ({ supplierName, unitPrice, quantity: 3, purchasedAt: now, notes: null });
  const part = (purchase: ReturnType<typeof buy>) => createPart({ ...base, name: "قطعة عداد", purchase }, owner);
  part(buy("مورد عداد الف", 1000));
  part(buy("مورد عداد باء", 2000));
  expect(listParts({ q: "قطعة عداد" }).rows[0]).toMatchObject({ purchased: 6, stores: 2, lastPurchase: now });
  expect(searchParts("قطعة عداد")[0].supplier).toContain("باء");
  const sup = listSuppliers({ q: "مورد عداد باء" }).rows[0];
  expect(sup).toMatchObject({ purchases: 1, spent: 6000 });
});
