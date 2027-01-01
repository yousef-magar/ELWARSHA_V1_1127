import { counted } from "@/lib/count";
import { describe, expect, it } from "vitest";
import { addMonths } from "@/lib/dates";
import { lifespan } from "@/lib/lifespan";
import { visitTotals } from "@/lib/money";
import { comparePrices } from "@/lib/prices";
import { customerSchema, invoiceSchema, vehicleSchema } from "@/lib/schemas";
import { normalizePhone } from "@/lib/text";
import { numbersToDigits, parseVoice } from "@/lib/voice-parser";

const flat = (t: string) => parseVoice(t).map((a) => ({ intent: a.intent, ...Object.fromEntries(Object.entries(a.fields).map(([k, f]) => [k, f!.value])) }));

describe("money", () => {
  it("total = parts + labor + expenses, and cost never leaks into it", () => {
    expect(visitTotals({ parts: [{ quantity: 2, unitPrice: 35000, unitCost: 30000 }, { quantity: 1.5, unitPrice: 101, unitCost: 1 }], labor: [{ amount: 50000 }], expenses: [{ amount: 2500 }] }))
      .toEqual({ partsTotal: 70152, partsCost: 60002, laborTotal: 50000, expensesTotal: 2500, total: 122652 });
  });
});

describe("prices", () => {
  it("matches the example in the requirements", () => {
    const p = [["محمود", 3, 380], ["محمد", 2, 320], ["أحمد", 1, 350]].map(([supplier, supplierId, v], i) => ({ supplier: String(supplier), supplierId: Number(supplierId), unitPrice: Number(v) * 100, purchasedAt: `2026-0${3 - i}-01` }));
    const r = comparePrices(p)!;
    expect([r.lowest.supplier, r.lowest.unitPrice, r.highest.unitPrice, r.average]).toEqual(["محمد", 32000, 38000, 35000]);
    expect(r.bySupplier.map((s) => s.supplier)).toEqual(["محمد", "أحمد", "محمود"]);
  });
});

describe("lifespan", () => {
  const base = { installedAt: "2026-01-31", installedMileage: 80000, lifespanKm: 20000, lifespanMonths: null, today: "2026-02-10", warnKm: 1000, warnDays: 30 };
  it("warns near 100,000 km for pads fitted at 80,000 with 20,000 km life", () => {
    expect(lifespan({ ...base, currentMileage: 98000 }).state).toBe("ok");
    expect(lifespan({ ...base, currentMileage: 99000 })).toMatchObject({ state: "soon", remainingKm: 1000, dueMileage: 100000 });
    expect(lifespan({ ...base, currentMileage: 100000 }).state).toBe("due");
  });
  it("whichever limit comes first wins", () => {
    expect(lifespan({ ...base, lifespanMonths: 1, currentMileage: 80100 })).toMatchObject({ state: "soon", dueDate: "2026-02-28" });
    expect(lifespan({ ...base, lifespanKm: null, currentMileage: 80100 }).state).toBe("untracked");
  });
  it("clamps month ends", () => expect(addMonths("2028-01-31", 1)).toBe("2028-02-29"));
});

describe("input", () => {
  it("accepts Arabic digits and folds phone formats", () => {
    expect(normalizePhone("+20 101 234 5678")).toBe("01012345678");
    expect(customerSchema.parse({ name: " أحمد ", phone: "٠١٠١٢٣٤٥٦٧٨", registeredAt: "2026-01-01", address: "" })).toMatchObject({ name: "أحمد", phone: "01012345678", address: null });
    expect(vehicleSchema.parse({ customerId: "1", brand: "x", model: "y", year: "٢٠١٧", currentMileage: "١٢٠,٠٠٠" })).toMatchObject({ year: 2017, currentMileage: 120000 });
  });
  it("rejects a blank required number instead of reading it as zero", () => {
    expect(vehicleSchema.safeParse({ customerId: 1, brand: "x", model: "y", year: "", currentMileage: "" }).success).toBe(false);
  });
  it("an invoice cannot be parsed without confirmation", () => {
    const inv = { supplierName: "أحمد", invoiceDate: "2026-01-01", source: "scan", items: [{ name: "فلتر", quantity: 1, unitPrice: 350 }] };
    expect(invoiceSchema.safeParse(inv).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...inv, confirmed: false }).success).toBe(false);
    expect(invoiceSchema.parse({ ...inv, confirmed: true }).items[0].unitPrice).toBe(35000);
  });
});

describe("offline voice parser", () => {
  it("reads spoken numbers", () => {
    expect(numbersToDigits("مية وعشرين ألف")).toBe("120000");
    expect(numbersToDigits("120 ألف كيلو")).toBe("120000 كيلو");
    expect(numbersToDigits("تسعمية وخمسين جنيه")).toBe("950 جنيه");
    expect(numbersToDigits("ألف ونص")).toBe("1500");
    expect(numbersToDigits("ألفين وتلتمية")).toBe("2300");
    expect(numbersToDigits("010 1234 5678")).toBe("010 1234 5678");
  });
  it.each([
    ["سجل عميل جديد اسمه أحمد محمد ورقم تليفونه 01012345678", [{ intent: "create_customer", name: "أحمد محمد", phone: "01012345678" }]],
    ["ضيف عربية لانسر موديل 2017 لون فضي.", [{ intent: "create_vehicle", brand: "ميتسوبيشي", model: "لانسر", year: "2017", color: "فضي" }]],
    ["عداد العربية 120 ألف كيلو.", [{ intent: "update_mileage", mileage: "120000" }]],
    ["ضيف طقم تيل فرامل بسعر 900 جنيه.", [{ intent: "add_part", name: "طقم تيل فرامل", price: "900", quantity: "1" }]],
    ["سجل مصنعية 500 جنيه.", [{ intent: "add_labor", amount: "500", description: "مصنعية" }]],
    ["فلتر زيت لانسر 2017 بسعر 350 جنيه من محل أحمد", [{ intent: "add_part", name: "فلتر زيت", compatibleVehicle: "لانسر 2017", price: "350", quantity: "1", supplier: "أحمد" }]],
    ["Add an oil filter for Mitsubishi Lancer 2017, purchased for 350 EGP from Ahmed's store.", [{ intent: "add_part", name: "oil filter", compatibleVehicle: "ميتسوبيشي لانسر 2017", price: "350", quantity: "1", supplier: "Ahmed" }]],
    ["قارن سعر فلتر الزيت بين المحلات", [{ intent: "compare_price", query: "فلتر الزيت" }]],
    ["ضيف طقم تيل فرامل بسعر 900 جنيه وسجل مصنعية 500 جنيه", [{ intent: "add_part", name: "طقم تيل فرامل", price: "900", quantity: "1" }, { intent: "add_labor", amount: "500", description: "مصنعية" }]],
  ])("%s", (t, want) => expect(flat(t)).toEqual(want));
  it("flags what it inferred", () => {
    expect(parseVoice("ضيف عربية لانسر")[0].fields.brand).toEqual({ value: "ميتسوبيشي", uncertain: true });
    expect(parseVoice("سجل عميل اسمه علي رقم 0101234567")[0].fields.phone?.uncertain).toBe(true);
  });
  it("returns nothing for chatter", () => expect(parseVoice("صباح الخير يا جماعة")).toEqual([]));
});

it("counts with the right form of the noun", () => {
  expect([1, 2, 3, 10, 11, 99, 100, 103, 0].map((n) => counted(n, "day"))).toEqual(["يوم واحد", "يومان", "3 أيام", "10 أيام", "11 يومًا", "99 يومًا", "100 يوم", "103 أيام", "0 يوم"]);
  expect([counted(2, "month", true), counted(2, "purchase", true), counted(2, "time", true)]).toEqual(["شهرين", "عمليتي شراء", "مرتين"]);
});

it("the spoken examples shown on screen are understood, formal or colloquial", () => {
  const of = (s: string) => parseVoice(s).map((a) => a.intent);
  expect(of("سجل عميل جديد اسمه أحمد محمد ورقم هاتفه 01012345678")).toEqual(["create_customer"]);
  const c = parseVoice("سجل عميل جديد اسمه أحمد محمد ورقم هاتفه 01012345678")[0].fields;
  expect([c.name?.value, c.phone?.value]).toEqual(["أحمد محمد", "01012345678"]);
  const v = parseVoice("أضف سيارة لانسر موديل 2017 لون فضي عداد 120 ألف كم")[0];
  expect([v.intent, v.fields.model?.value, v.fields.year?.value, v.fields.color?.value, v.fields.mileage?.value]).toEqual(["create_vehicle", "لانسر", "2017", "فضي", "120000"]);
  const m = parseVoice("عداد السيارة 120 ألف كم")[0];
  expect([m.intent, m.fields.mileage?.value]).toEqual(["update_mileage", "120000"]);
  const p = parseVoice("أضف طقم تيل فرامل بسعر 900 جنيه وسجل مصنعية 500 جنيه");
  expect(p.map((a) => [a.intent, a.fields.name?.value, a.fields.price?.value ?? a.fields.amount?.value])).toEqual([["add_part", "طقم تيل فرامل", "900"], ["add_labor", undefined, "500"]]);
  expect(of("ضيف عربية لانسر")).toEqual(["create_vehicle"]);
});
