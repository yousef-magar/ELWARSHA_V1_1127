import { z } from "zod";
import { isDate, today } from "./dates";
import { PART_ANSWERS, VISIT_STATUSES } from "./domain";
import { toPiasters } from "./money";
import { latinDigits, normalizePhone } from "./text";

/**
 * Every write goes through these. Inputs are what a person types (EGP, Arabic or
 * Latin digits, blank strings); outputs are what the database stores.
 */
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const toNumber = (v: unknown) => {
  if (typeof v !== "string") return v;
  const s = latinDigits(v).replace(/[,\s]/g, "");
  return s === "" ? null : Number(s);
};

const text = (label: string, max = 200) =>
  z.string({ error: `أدخل ${label}` }).trim().min(1, `أدخل ${label}`).max(max, `${label}: النص طويل جدًا`);
const optText = (max = 500) => z.preprocess(blank, z.string().trim().max(max, "النص طويل جدًا").nullish()).transform((v) => v ?? null);
const date = (label: string) => z.string({ error: `أدخل ${label}` }).refine(isDate, `${label}: القيمة غير صحيحة`);

/** Something that already happened. A year typed wrong would otherwise become the car's newest reading. */
const pastDate = (label: string) => date(label).refine((v) => !isDate(v) || v <= today(), `${label}: لا يمكن أن يكون بعد تاريخ اليوم`);

const num = (label: string) => z.number({ error: `${label}: أدخل رقمًا` });
const int = (label: string, min: number, max: number) =>
  z.preprocess(toNumber, num(label).int(`${label}: أدخل عددًا صحيحًا`).min(min, `${label}: القيمة أقل من المسموح به`).max(max, `${label}: القيمة أكبر من المسموح به`));
const optInt = (label: string, min: number, max: number) =>
  z.preprocess(toNumber, num(label).int(`${label}: أدخل عددًا صحيحًا`).min(min, `${label}: القيمة أقل من المسموح به`).max(max, `${label}: القيمة أكبر من المسموح به`).nullish())
    .transform((v) => v ?? null);

const egp = (label: string) => num(label).min(0, `${label}: لا يمكن أن تكون القيمة سالبة`).max(10_000_000, `${label}: القيمة أكبر من المسموح به`);
const money = (label: string) => z.preprocess(toNumber, egp(label)).transform(toPiasters);
const optMoney = (label: string) => z.preprocess(toNumber, egp(label).nullish()).transform((v) => (v == null ? null : toPiasters(v)));
const quantity = z.preprocess(toNumber, num("الكمية").positive("يجب أن تكون الكمية أكبر من صفر").max(100_000, "الكمية أكبر من المسموح به"));
const ref = (label: string) => z.preprocess(toNumber, z.number({ error: `اختر ${label}` }).int().positive(`اختر ${label}`));
const optRef = z.preprocess(toNumber, z.number().int().positive().nullish()).transform((v) => v ?? null);

const MILEAGE_MAX = 3_000_000;

export const customerSchema = z.object({
  name: text("اسم العميل", 120),
  phone: z.string({ error: "أدخل رقم الهاتف" }).transform(normalizePhone).pipe(z.string().min(7, "رقم الهاتف غير صحيح").max(15, "رقم الهاتف غير صحيح")),
  address: optText(300),
  occupation: optText(120),
  notes: optText(2000),
  registeredAt: pastDate("تاريخ التسجيل"),
});

export const vehicleSchema = z.object({
  customerId: ref("العميل"),
  brand: text("الماركة", 60),
  model: text("الموديل", 60),
  year: int("سنة الصنع", 1950, 2100),
  color: optText(40),
  plate: optText(30),
  vin: optText(40),
  currentMileage: int("قراءة العداد", 0, MILEAGE_MAX),
  notes: optText(2000),
});

export const mileageSchema = z.object({ mileage: int("قراءة العداد", 0, MILEAGE_MAX), confirmMileage: z.boolean().default(false) });

const lifespanFields = {
  lifespanKm: optInt("العمر بالكيلومتر", 1, 1_000_000),
  lifespanMonths: optInt("العمر بالأشهر", 1, 600),
};

export const visitSchema = z.object({
  vehicleId: ref("السيارة"),
  visitDate: pastDate("تاريخ الزيارة"),
  mileage: int("قراءة العداد", 0, MILEAGE_MAX),
  complaint: text("شكوى العميل", 2000),
  diagnosis: optText(3000),
  repair: optText(3000),
  technicianNotes: optText(3000),
  status: z.enum(VISIT_STATUSES),
  confirmMileage: z.boolean().default(false),
  parts: z.array(z.object({
    id: optRef,
    partId: optRef,
    // Who it came from is required: part quality is judged per supplier.
    supplierName: z.string({ error: "اكتب مصدر هذه القطعة" }).trim().min(1, "اكتب مصدر هذه القطعة").max(120, "الاسم طويل جدًا"),
    name: text("اسم القطعة", 160),
    quantity,
    unitPrice: money("سعر البيع"),
    unitCost: money("سعر الشراء"),
    ...lifespanFields,
  })).max(200),
  labor: z.array(z.object({ description: text("وصف المصنعية", 300), amount: money("قيمة المصنعية") })).max(100),
  expenses: z.array(z.object({ description: text("وصف المصروف", 300), amount: money("قيمة المصروف") })).max(100),
  /** The customer's answers about parts fitted earlier. */
  checks: z.array(z.object({ installationId: z.number().int().positive(), answer: z.enum(PART_ANSWERS) })).max(200).default([]),
});
export const catalogSchema = z.object({ brand: text("الماركة", 60), model: z.string().trim().max(60, "الموديل طويل جدًا").default("") });
export const visitStatusSchema = z.object({ status: z.enum(VISIT_STATUSES) });

const partIdentity = {
  name: text("اسم القطعة", 160),
  partBrand: optText(80),
  partNumber: optText(80),
  category: z.preprocess((v) => blank(v) ?? "أخرى", text("الفئة", 60)),
  compatibleVehicle: optText(160),
};
export const partSchema = z.object({ ...partIdentity, ...lifespanFields, notes: optText(2000) });

export const purchaseSchema = z.object({
  supplierName: text("اسم المحل", 120),
  unitPrice: money("سعر الشراء"),
  quantity,
  purchasedAt: pastDate("تاريخ الشراء"),
  notes: optText(1000),
});
export const partCreateSchema = partSchema.extend({ purchase: purchaseSchema });

export const supplierSchema = z.object({
  name: text("اسم المحل", 120),
  phone: optText(30),
  address: optText(300),
  notes: optText(2000),
});

export const invoiceSchema = z.object({
  supplierName: text("اسم المحل", 120),
  invoiceNumber: optText(60),
  invoiceDate: pastDate("تاريخ الفاتورة"),
  statedTotal: optMoney("إجمالي الفاتورة"),
  vehicleId: optRef,
  uploadId: z.preprocess(blank, z.uuid().nullish()).transform((v) => v ?? null),
  source: z.enum(["manual", "scan"]),
  notes: optText(2000),
  items: z.array(z.object({ partId: optRef, ...partIdentity, quantity, unitPrice: money("السعر") }))
    .min(1, "أضف قطعة واحدة على الأقل").max(200),
  // The client may only send this from the "Confirm & Save" button.
  confirmed: z.literal(true, { error: "يجب مراجعة البيانات وتأكيد الحفظ" }),
});

export const installationSchema = z.object({
  vehicleId: ref("السيارة"),
  partName: text("اسم القطعة", 160),
  installedAt: pastDate("تاريخ التركيب"),
  installedMileage: int("العداد عند التركيب", 0, MILEAGE_MAX),
  ...lifespanFields,
});
export const installationUpdateSchema = z.object({ ...lifespanFields, closed: z.boolean() });

const password = z.string({ error: "أدخل كلمة المرور" }).min(8, "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل").max(200);
const username = z.string({ error: "أدخل اسم المستخدم" }).trim().toLowerCase()
  .regex(/^[a-z0-9._-]{3,40}$/, "اسم المستخدم: 3 أحرف إنجليزية أو أرقام على الأقل");

export const setupSchema = z.object({ workshopName: text("اسم الورشة", 120), name: text("الاسم", 120), username, password });
export const loginSchema = z.object({ username: z.string().trim().toLowerCase().max(100), password: z.string().max(200) });
export const userCreateSchema = z.object({ name: text("الاسم", 120), username, password, role: z.enum(["owner", "staff"]) });
export const userUpdateSchema = z.object({
  name: text("الاسم", 120),
  role: z.enum(["owner", "staff"]),
  active: z.boolean(),
  password: z.preprocess((v) => blank(v) ?? undefined, password.optional()),
});

export const settingsSchema = z.object({
  workshopName: text("اسم الورشة", 120),
  phone: optText(40),
  address: optText(300),
  warnKm: int("حد التنبيه بالكيلومتر", 0, 100_000),
  warnDays: int("حد التنبيه بالأيام", 0, 365),
});

/** Typed by hand in the reset dialog; the question about backups has no default. */
export const RESET_WORD = "امسح";
export const resetSchema = z.object({ confirm: z.string().trim().refine((v) => v === RESET_WORD, `اكتب كلمة ${RESET_WORD} للتأكيد`), deleteBackups: z.boolean({ error: "اختر ما تريد فعله بالنسخ الاحتياطية" }) });

export const transcriptSchema = z.object({ transcript: text("النص", 2000) });
export const restoreSchema = z.object({ entity: z.enum(["customer", "vehicle", "visit", "part", "supplier", "invoice"]), id: z.number().int().positive() });

export type CustomerInput = z.output<typeof customerSchema>;
export type VehicleInput = z.output<typeof vehicleSchema>;
export type VisitInput = z.output<typeof visitSchema>;
export type PartInput = z.output<typeof partSchema>;
export type PartCreateInput = z.output<typeof partCreateSchema>;
export type PurchaseInput = z.output<typeof purchaseSchema>;
export type SupplierInput = z.output<typeof supplierSchema>;
export type InvoiceInput = z.output<typeof invoiceSchema>;
export type InstallationInput = z.output<typeof installationSchema>;
export type SettingsInput = z.output<typeof settingsSchema>;
