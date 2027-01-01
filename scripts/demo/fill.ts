import sharp from "sharp";
import { addDays, dayStart, today } from "@/lib/dates";
import type { PartAnswer, VisitStatus } from "@/lib/domain";
import { customerSchema, invoiceSchema, partCreateSchema, purchaseSchema, supplierSchema, vehicleSchema, visitSchema } from "@/lib/schemas";
import { handle } from "@/server/db/client";
import { restore } from "@/server/services/admin";
import { createCustomer, deleteCustomer, updateCustomer } from "@/server/services/customers";
import { vehicleInstallations } from "@/server/services/installations";
import { saveInvoice } from "@/server/services/invoices";
import { addPurchase, createPart, deletePart, getPart } from "@/server/services/parts";
import { saveSupplier, supplierKey } from "@/server/services/suppliers";
import { saveUpload } from "@/server/services/uploads";
import { createVehicle, deleteVehicle, recomputeMileage, updateMileage } from "@/server/services/vehicles";
import { deleteVisit, getVisit, saveVisit, setVisitStatus } from "@/server/services/visits";

/**
 * Made-up workshop data for demonstrations. Everything goes through the same services and
 * validation as the screens, in date order; only the log's clock is moved back to match.
 */
const NOTE = "بيانات تجريبية للشرح";
const FIRST_PHONE = "01000000001";

const SUPPLIERS = {
  amana: ["محل الأمانة", "0100000101", "شارع التوفيقية، القاهرة"], nour: ["محل النور لقطع الغيار", "0100000102", "الحرفيين، القاهرة"], karim: ["محل أبو كريم", "0100000103", "شارع الجيش، طنطا"],
  sharq: ["مركز الشرق", "0100000104", "مدينة نصر، القاهرة"], oils: ["المصرية للزيوت", "0100000105", "شبرا، القاهرة"],
} as const;
type S = keyof typeof SUPPLIERS;

// name, brand, number, category, fits, life km, life months, purchases: [supplier, days ago, price, quantity]
type PartRow = [string, string | null, string | null, string, string | null, number | null, number | null, [S, number, number, number][]];
const PARTS: Record<string, PartRow> = {
  oil: ["زيت موتور 5W30", "موبيل", "M1-5W30", "زيوت وسوائل", null, 10000, 6, [["oils", 175, 980, 12], ["sharq", 113, 1090, 6], ["oils", 40, 1050, 12]]],
  oilFilter: ["فلتر زيت", "مان", "W811/80", "فلاتر", "كيا وهيونداي", 10000, 6, [["nour", 174, 180, 10], ["amana", 95, 220, 5], ["nour", 35, 210, 10]]],
  airFilter: ["فلتر هواء", "مان", "C2201", "فلاتر", "كيا سيراتو", 20000, 12, [["nour", 160, 260, 6], ["karim", 70, 340, 3]]],
  crankA: ["كرنك", "كوري", "23110-2B", "موتور", "كيا سيراتو", 120000, 60, [["amana", 156, 5200, 1]]],
  crankN: ["كرنك", "أصلي", "23110-2B-OE", "موتور", "كيا سيراتو", 150000, 60, [["nour", 62, 6900, 2]]],
  padsK: ["تيل فرامل أمامي", "صيني", null, "فرامل", "ميتسوبيشي لانسر", 30000, 18, [["karim", 150, 420, 4]]],
  padsA: ["تيل فرامل أمامي", "بريمبو", "P54030", "فرامل", "ميتسوبيشي لانسر", 30000, 18, [["sharq", 120, 1020, 2], ["amana", 55, 950, 4], ["nour", 20, 1150, 2]]],
  battery: ["بطارية 70 أمبير", "كلورايد", "CL70", "كهرباء", null, null, 18, [["sharq", 140, 2600, 3], ["nour", 45, 2950, 2]]],
  plugs: ["طقم بوجيهات", "إن جي كيه", "BKR6E", "موتور", "نيسان صني", 30000, 24, [["nour", 130, 480, 5], ["amana", 48, 560, 3]]],
  shock: ["مساعد أمامي", "كايابا", "339", "عفشة وتعليق", "هيونداي إلنترا", 60000, 36, [["sharq", 100, 1650, 4], ["karim", 30, 1900, 2]]],
  radiator: ["ردياتير مياه", "كوري", null, "تبريد", "هيونداي أكسنت", 100000, 60, [["amana", 85, 2300, 1], ["sharq", 82, 2750, 1]]],
  clutch: ["طقم دبرياج", "فاليو", "826", "فتيس ودبرياج", "شيفروليه أوبترا", 90000, 48, [["nour", 75, 4100, 1]]],
  belt: ["سير كاتينة", "جيتس", "K015", "موتور", "تويوتا كورولا", 60000, 48, [["sharq", 90, 890, 3]]],
  freon: ["فريون تكييف", null, "R134", "تبريد", null, null, 12, [["sharq", 119, 350, 10]]],
  wiper: ["مساحات زجاج", "بوش", null, "هيكل وإضاءة", null, null, 12, [["karim", 60, 190, 6]]],
  old: ["فلتر بنزين", "قديم", null, "فلاتر", "فيات 128", null, null, [["karim", 165, 60, 1]]],
};

const CUSTOMERS: Record<string, [string, string | null, string | null]> = {
  ahmed: ["أحمد سمير", "محاسب", "مدينة نصر، القاهرة"], mona: ["منى عبد الله", "طبيبة", "المعادي، القاهرة"], tarek: ["طارق فؤاد", "سائق أوبر", "شبرا، القاهرة"], hoda: ["هدى إبراهيم", "مدرسة", "حلوان، القاهرة"],
  karim: ["كريم مصطفى", "مهندس", "الدقي، الجيزة"], samir: ["سمير جرجس", "تاجر", "مصر الجديدة، القاهرة"], youssef: ["يوسف علاء", "طالب", "فيصل، الجيزة"], nadia: ["نادية حسين", null, "العباسية، القاهرة"],
  walid: ["وليد شوقي", "مقاول", "الهرم، الجيزة"], rania: ["رانيا محمود", "محامية", "الزمالك، القاهرة"], sayed: ["سيد عبد الحميد", "سائق تاكسي", "إمبابة، الجيزة"], extra: ["عميل مسجّل بالخطأ", null, null], fleet: ["شركة النقل السريع", "شركة", "السادس من أكتوبر، الجيزة"],
};

// customer, brand, model, year, colour, plate, vin, km when registered, km per day, days ago registered
type CarRow = [string, string, string, number, string, string, string | null, number, number, number];
const CARS: Record<string, CarRow> = {
  ceratoA: ["ahmed", "كيا", "سيراتو", 2016, "فضي", "أ ب ج 1234", "KNAFX4A68G5340176", 81000, 65, 172], ceratoB: ["mona", "كيا", "سيراتو", 2018, "أبيض", "س ص ع 5678", "KNAFX4A68J5391842", 54000, 40, 165],
  ceratoC: ["tarek", "كيا", "سيراتو", 2015, "أسود", "ط ر ق 4321", null, 143000, 160, 158], lancer: ["hoda", "ميتسوبيشي", "لانسر", 2014, "نبيتي", "هـ د ى 2580", "JMYSRCY2A8U001234", 121000, 45, 168],
  elantra: ["karim", "هيونداي", "إلنترا", 2019, "رمادي", "ك ر م 7007", "KMHDG41LBKU482915", 62000, 70, 150], sunny: ["samir", "نيسان", "صني", 2020, "أبيض", "س م ر 9090", null, 47000, 55, 140],
  accent: ["youssef", "هيونداي", "أكسنت", 2012, "أزرق", "ي و س 1122", null, 188000, 35, 135], corolla: ["nadia", "تويوتا", "كورولا", 2017, "فضي", "ن د ى 3344", null, 96000, 42, 130],
  optra: ["walid", "شيفروليه", "أوبترا", 2013, "ذهبي", "و ل د 6655", null, 164000, 70, 120], jetour: ["rania", "جيتور", "X70", 2023, "أسود", "ر ن ا 8181", null, 21000, 38, 75],
  taxi: ["sayed", "نيسان", "صني", 2018, "أبيض", "س ي د 7412", null, 210000, 190, 125], spare: ["extra", "فيات", "128", 1985, "أخضر", "غ ل ط 1", null, 300000, 1, 30],
};

interface VisitRow { ago: number; car: string; complaint: string; diagnosis?: string; repair?: string; note?: string; status?: VisitStatus; parts?: [string, S, number?][]; labor?: [string, number][]; extra?: [string, number][]; said?: Record<string, PartAnswer>; then?: (id: number) => void }
const service = (ago: number, car: string, oilFrom: S = "oils", labor = 200, more: Partial<VisitRow> = {}): VisitRow =>
  ({ ago, car, complaint: "صيانة دورية وتغيير زيت", repair: "تغيير زيت وفلتر ومراجعة السوائل", parts: [["oil", oilFrom], ["oilFilter", "nour"]], labor: [["تغيير زيت وفلتر", labor]], ...more });

function visitRows(owner: number): VisitRow[] {
  return [
    service(171, "ceratoA"), service(164, "ceratoB"),
    { ago: 155, car: "ceratoA", complaint: "صوت خبط قوي في المحرك", diagnosis: "الكرنك متآكل ويحتاج إلى تغيير", repair: "تغيير الكرنك", parts: [["crankA", "amana"]], labor: [["فك وتركيب موتور", 2800]], extra: [["خراطة", 600]] },
    service(154, "ceratoC"),
    { ago: 148, car: "lancer", complaint: "صوت في الفرامل عند التوقف", diagnosis: "تيل الفرامل الأمامي متآكل", repair: "تغيير التيل الأمامي", parts: [["padsK", "karim"]], labor: [["تغيير تيل فرامل", 250]] },
    service(145, "elantra"),
    { ago: 138, car: "sunny", complaint: "السيارة لا تعمل صباحًا", diagnosis: "البطارية ضعيفة", repair: "تغيير البطارية", parts: [["battery", "sharq"]], labor: [["كشف كهرباء", 150]] },
    { ago: 128, car: "sunny", complaint: "تقطيع في السحب", diagnosis: "البوجيهات تالفة", repair: "تغيير طقم البوجيهات", parts: [["plugs", "nour"]], labor: [["تغيير بوجيهات", 200]] },
    service(124, "taxi"),
    { ago: 118, car: "accent", complaint: "التكييف لا يبرّد", diagnosis: "نقص في الفريون", repair: "شحن الفريون والكشف عن التسريب", parts: [["freon", "sharq", 2]], labor: [["شحن تكييف", 300]] },
    service(112, "corolla", "sharq"),
    { ago: 98, car: "elantra", complaint: "خبط في العفشة عند المطبات", diagnosis: "المساعدان الأماميان ضعيفان", repair: "تغيير المساعدين الأماميين", parts: [["shock", "sharq", 2]], labor: [["تغيير مساعدين", 600], ["ضبط زوايا", 250]] },
    { ago: 88, car: "corolla", complaint: "صوت صفير من المحرك", diagnosis: "سير الكاتينة متشقق", repair: "تغيير سير الكاتينة", parts: [["belt", "sharq"]], labor: [["تغيير سير كاتينة", 700]] },
    { ago: 81, car: "accent", complaint: "ترتفع حرارة المحرك في الزحام", diagnosis: "الردياتير مسدود وبه تسريب", repair: "تغيير الردياتير", parts: [["radiator", "amana"]], labor: [["تغيير ردياتير", 500]], extra: [["مياه ردياتير", 120]], said: { "فريون تكييف": "working" } },
    { ago: 74, car: "optra", complaint: "الدبرياج ينزلق عند الصعود", diagnosis: "طقم الدبرياج تالف", repair: "تغيير طقم الدبرياج", parts: [["clutch", "nour"]], labor: [["فك وتركيب فتيس", 1500]], extra: [["سحب السيارة", 450]] },
    service(72, "jetour", "sharq"), service(66, "taxi"),
    { ago: 60, car: "ceratoA", complaint: "عاد صوت الخبط في المحرك", diagnosis: "تعطّل الكرنك المركّب مبكرًا", repair: "استبدال الكرنك بآخر أصلي", note: "تعطّل الكرنك المشترى من محل الأمانة بعد 3 أشهر", parts: [["crankN", "nour"]], labor: [["فك وتركيب موتور", 2800]], said: { "كرنك كوري": "failed" } },
    { ago: 52, car: "lancer", complaint: "عاد الصفير في الفرامل", diagnosis: "تآكل التيل الصيني مبكرًا", repair: "استبدال التيل بنوع أفضل", parts: [["padsA", "amana"]], labor: [["تغيير تيل فرامل", 250]], said: { "تيل فرامل أمامي صيني": "failed" } },
    { ago: 47, car: "taxi", complaint: "تقطيع وضعف في العزم", diagnosis: "البوجيهات تالفة", repair: "تغيير طقم البوجيهات", parts: [["plugs", "amana"]], labor: [["تغيير بوجيهات", 200]] },
    { ago: 44, car: "optra", complaint: "لمبة البطارية مضاءة", diagnosis: "البطارية تالفة", repair: "تغيير البطارية وفحص الدينامو", parts: [["battery", "nour"]], labor: [["كشف كهرباء", 200]], said: { "طقم دبرياج فاليو": "working" } },
    service(38, "ceratoC"),
    { ago: 33, car: "sunny", complaint: "المساحات لا تمسح الزجاج جيدًا", repair: "تغيير المساحات", parts: [["wiper", "karim"]], labor: [["تركيب", 50]], said: { "بطارية 70 أمبير كلورايد": "working" } },
    { ago: 28, car: "elantra", complaint: "صوت خبط في العفشة الخلفية", diagnosis: "تآكل جلب المقصات الخلفية", repair: "تغيير الجلب وضبط الزوايا", labor: [["تغيير جلب مقصات", 450]], said: { "مساعد أمامي كايابا": "working" } },
    { ago: 21, car: "corolla", complaint: "كشف عام على السيارة", repair: "فحص العفشة والفرامل والسوائل", labor: [["كشف عام", 300]], said: { "سير كاتينة جيتس": "working" } },
    service(13, "taxi", "oils", 220),
    { ago: 11, car: "accent", complaint: "إضاءة الفرامل لا تعمل", repair: "تغيير اللمبات والفيوز", labor: [["كشف كهرباء", 180]] },
    { ago: 9, car: "jetour", complaint: "رعشة في الدركسيون عند السرعات العالية", repair: "ترصيص وضبط زوايا", labor: [["ترصيص وضبط زوايا", 350]] },
    { ago: 7, car: "ceratoB", complaint: "فلتر الهواء يحتاج إلى تغيير", repair: "تغيير فلتر الهواء", parts: [["airFilter", "nour"]], labor: [["تركيب فلتر", 50]] },
    { ago: 6, car: "sunny", complaint: "زيارة سُجّلت مرتين خطأً", status: "pending", then: (id) => deleteVisit(id, owner) },
    { ago: 4, car: "optra", complaint: "تسريب زيت أسفل المحرك", diagnosis: "تلف جوان الكارتير", status: "waiting_parts", labor: [["كشف تسريب", 150]] },
    { ago: 2, car: "lancer", complaint: "تكتكة في العفشة اليمنى", diagnosis: "الكوبلن الأيمن يحتاج إلى تغيير", status: "in_progress", labor: [["فك العفشة الأمامية", 300]] },
    { ago: 1, car: "ceratoC", complaint: "فرامل ضعيفة", status: "in_progress", labor: [["كشف فرامل", 100]] },
    { ago: 0, car: "jetour", complaint: "صوت تزييق من المساحات على الزجاج", repair: "تغيير المساحات", parts: [["wiper", "karim"]], labor: [["تركيب", 50]] },
    { ago: 0, car: "taxi", complaint: "ترتفع حرارة المحرك عند السرعات العالية", status: "pending" },
    { ago: 0, car: "corolla", complaint: "صيانة قبل السفر", status: "pending" },
  ];
}

// Ten identical cars, one kind of part, four sources: the example for the comparison page.
const SHARK_PARTS: Record<string, PartRow> = {
  sharkCheap: ["كرنك", "صيني", null, "موتور", "ميتسوبيشي لانسر شارك", 100000, 60, [["karim", 410, 2400, 3]]],
  sharkMid: ["كرنك", "تايواني", "1005A", "موتور", "ميتسوبيشي لانسر شارك", 100000, 60, [["amana", 410, 3900, 2]]],
  sharkGood: ["كرنك", "كوري", "1005A-K", "موتور", "ميتسوبيشي لانسر شارك", 100000, 60, [["sharq", 410, 5400, 2]]],
  sharkBest: ["كرنك", "أصلي ياباني", "1005A-OE", "موتور", "ميتسوبيشي لانسر شارك", 100000, 60, [["nour", 410, 8800, 9]]],
};
// part, supplier, days ago fitted, days ago it failed (null: still fitted), km per day
const SHARKS: [string, S, number, number | null, number][] = [
  ["sharkCheap", "karim", 300, 270, 67], ["sharkCheap", "karim", 250, 205, 60], ["sharkCheap", "karim", 120, 40, 45], ["sharkMid", "amana", 380, 200, 30], ["sharkMid", "amana", 290, 95, 32],
  ["sharkGood", "sharq", 400, 35, 28], ["sharkGood", "sharq", 330, null, 30], ["sharkBest", "nour", 405, null, 36], ["sharkBest", "nour", 360, null, 41], ["sharkBest", "nour", 200, null, 38],
];
const SHARK_CARS = Object.fromEntries(SHARKS.map(([, , , , perDay], i): [string, CarRow] => [`shark${i + 1}`, ["fleet", "ميتسوبيشي", "لانسر شارك", 2020, i % 2 ? "أبيض" : "فضي", `ش ر ك ${2001 + i}`, null, 70000 + i * 3100, perDay, 412]]));
const sharkRows = (): VisitRow[] => SHARKS.flatMap(([part, from, fitted, failed], i) => {
  const car = `shark${i + 1}`;
  const name = [SHARK_PARTS[part][0], SHARK_PARTS[part][1]].join(" ");
  const swap = { car, complaint: "صوت خبط في المحرك", repair: "تغيير الكرنك", labor: [["فك وتركيب موتور", 2800]] as [string, number][] };
  return [
    { ...swap, ago: fitted, diagnosis: "الكرنك متآكل", parts: [[part, from]] },
    ...(failed === null ? [] : [{ ...swap, ago: failed, diagnosis: `تعطّل ${name}`, parts: [["sharkBest", "nour"]] as [string, S][], said: { [name]: "failed" as const } }]),
    { ago: 15 + i, car, complaint: "كشف دوري", repair: "مراجعة عامة", labor: [["كشف عام", 250]], said: { [failed === null ? name : "كرنك أصلي ياباني"]: "working" } },
  ];
});

/** A picture of a shop invoice, clearly marked as a sample. */
async function invoicePhoto(shop: string, no: string, date: string, items: [string, number, number][]) {
  const t = (x: number, y: number, s: string | number, size = 34, extra = "") => `<text x="${x}" y="${y}" font-family="Arial, Tahoma" font-size="${size}" fill="#223" ${extra}>${s}</text>`;
  const rows = items.map(([n, q, p], i) => { const y = 470 + i * 70; return t(1010, y, n, 34, 'text-anchor="middle"') + t(620, y, q) + t(400, y, p) + t(160, y, q * p); }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1300" height="1000"><rect width="1300" height="1000" fill="#f6f1e4"/>${t(650, 110, shop, 64, 'text-anchor="middle"')}${t(650, 175, "عينة للشرح، وليست فاتورة حقيقية", 30, 'text-anchor="middle"')}
    ${t(900, 270, `رقم: ${no}`)}${t(140, 270, date)}<line x1="100" x2="1200" y1="320" y2="320" stroke="#223" stroke-width="3"/>${t(1010, 380, "الصنف", 34, 'text-anchor="middle"')}${t(600, 380, "العدد")}${t(390, 380, "السعر")}${t(150, 380, "القيمة")}${rows}
    ${t(820, 900, "الإجمالي", 44)}${t(160, 900, items.reduce((s, [, q, p]) => s + q * p, 0), 44)}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

/** Adds whichever of the two sets is missing, so an app filled before the second set existed gets only that one. */
export async function fillDemo(owner: number) {
  const has = (sql: string) => !!handle().sqlite.prepare(sql).get(NOTE);
  const main = has(`select 1 from customers where phone = '${FIRST_PHONE}' and notes = ?`);
  const sharks = has("select 1 from vehicles where plate = 'ش ر ك 2001' and notes = ?");
  if (main && sharks) throw new Error("البيانات التجريبية موجودة بالفعل");
  const a = main ? null : await fill(owner, CARS, PARTS, visitRows(owner), true);
  const b = sharks ? null : await fill(owner, SHARK_CARS, SHARK_PARTS, sharkRows(), false);
  return { cars: { ...a?.cars, ...b?.cars }, parts: { ...a?.parts, ...b?.parts } };
}

async function fill(owner: number, CARS: Record<string, CarRow>, PARTS: Record<string, PartRow>, visits: VisitRow[], full: boolean) {
  const { sqlite } = handle();
  const now = today();
  const on = (ago: number) => addDays(now, -ago);
  let minute = 0;
  const supplierExists = (name: string) => !!sqlite.prepare("select 1 from suppliers where name_key = ? and deleted_at is null").get(supplierKey(name));
  /** Runs one action and dates its log entries to the day it is about. */
  const at = async <T>(ago: number, fn: () => T | Promise<T>): Promise<T> => {
    const mark = sqlite.prepare("select coalesce(max(id), 0) from activity_log").pluck().get();
    const r = await fn();
    if (ago > 0) sqlite.prepare("update activity_log set created_at = ? where id > ?").run(new Date(new Date(dayStart(on(ago))).getTime() + (600 + (minute = (minute + 37) % 480)) * 60_000).toISOString(), mark);
    return r;
  };
  const jobs: [ago: number, order: number, fn: () => unknown][] = [];
  const customerIds: Record<string, number> = {}, cars: Record<string, number> = {}, parts: Record<string, number> = {};

  for (const [name, phone, address] of Object.values(SUPPLIERS)) jobs.push([180, 0, () => supplierExists(name) || saveSupplier(null, supplierSchema.parse({ name, phone, address, notes: NOTE }), owner)]);
  const customer = (k: string) => { const [name, occupation, address] = CUSTOMERS[k]; const i = Object.keys(CUSTOMERS).indexOf(k); return { name, occupation, address, phone: `010000000${String(i + 1).padStart(2, "0")}`, notes: NOTE }; };
  for (const [k, c] of Object.entries(CARS)) {
    const [owns, brand, model, year, color, plate, vin, km, , ago] = c;
    jobs.push([ago, 1, () => { customerIds[owns] ??= createCustomer(customerSchema.parse({ ...customer(owns), registeredAt: on(ago) }), owner).id; }]);
    jobs.push([ago, 2, () => {
      const id = cars[k] = createVehicle(vehicleSchema.parse({ customerId: customerIds[owns], brand, model, year, color, plate, vin, currentMileage: km, notes: NOTE }), owner).id;
      // The screens date a first reading today; this one belongs to the day the car was registered.
      sqlite.prepare("update vehicle_mileage_history set recorded_at = ? where vehicle_id = ?").run(on(ago), id);
      recomputeMileage(id);
    }]);
  }
  for (const [k, [name, partBrand, partNumber, category, compatibleVehicle, lifespanKm, lifespanMonths, buys]] of Object.entries(PARTS)) buys.forEach(([s, ago, unitPrice, quantity], i) => jobs.push([ago, 0, () => {
    const purchase = { supplierName: SUPPLIERS[s][0], unitPrice, quantity, purchasedAt: on(ago), notes: null };
    if (i) addPurchase(parts[k], purchaseSchema.parse(purchase), owner);
    else parts[k] = createPart(partCreateSchema.parse({ name, partBrand, partNumber, category, compatibleVehicle, lifespanKm, lifespanMonths, notes: NOTE, purchase }), owner).id;
  }]));

  const ids: Record<string, number> = {};
  for (const v of visits) jobs.push([v.ago, 3, () => {
    const [, , , , , , , km, perDay, since] = CARS[v.car];
    const fitted = vehicleInstallations(cars[v.car]).filter((i) => i.active);
    const checks = Object.entries(v.said ?? {}).map(([name, answer]) => { const i = fitted.find((x) => x.partName === name); if (!i) throw new Error(`غير مركّبة: ${name}`); return { installationId: i.id, answer }; });
    const status = v.status ?? "delivered";
    const input = visitSchema.parse({
      vehicleId: cars[v.car], visitDate: on(v.ago), mileage: km + (since - v.ago) * perDay, complaint: v.complaint, diagnosis: v.diagnosis, repair: v.repair, technicianNotes: v.note, status: status === "delivered" ? "in_progress" : status, checks,
      parts: (v.parts ?? []).map(([k, s, quantity = 1]) => {
        const p = getPart(parts[k]);
        const cost = [...PARTS[k][7]].filter(([from, ago]) => from === s && ago >= v.ago).at(-1)![2];
        return { partId: p.id, name: [p.name, p.partBrand].filter(Boolean).join(" "), supplierName: SUPPLIERS[s][0], quantity, unitCost: cost, unitPrice: Math.ceil((cost * 1.25) / 10) * 10, lifespanKm: p.lifespanKm, lifespanMonths: p.lifespanMonths };
      }),
      labor: (v.labor ?? []).map(([description, amount]) => ({ description, amount })), expenses: (v.extra ?? []).map(([description, amount]) => ({ description, amount })),
    });
    const { id } = saveVisit(null, input, owner);
    ids[`${v.car}${v.ago}`] = id;
    if (status === "delivered") { setVisitStatus(id, "completed", owner); setVisitStatus(id, "delivered", owner); }
    v.then?.(id);
  }]);

  if (full) {
  const invoice = (ago: number, s: S, no: string, items: [string, number, number][], photo = false, car?: string) => jobs.push([ago, 0.5, async () => {
    const named = items.map(([k, q, p]) => [[PARTS[k][0], PARTS[k][1]].filter(Boolean).join(" "), q, p] as [string, number, number]);
    const upload = photo ? await saveUpload(await invoicePhoto(SUPPLIERS[s][0], no, on(ago), named), owner) : null;
    saveInvoice(null, invoiceSchema.parse({
      supplierName: SUPPLIERS[s][0], invoiceNumber: no, invoiceDate: on(ago), statedTotal: items.reduce((t, [, q, p]) => t + q * p, 0), vehicleId: car ? cars[car] : null, uploadId: upload?.id ?? null, source: photo ? "scan" : "manual", notes: NOTE, confirmed: true,
      items: items.map(([k, quantity, unitPrice]) => { const p = getPart(parts[k]); return { partId: p.id, name: p.name, partBrand: p.partBrand, partNumber: p.partNumber, category: p.category, compatibleVehicle: p.compatibleVehicle, quantity, unitPrice }; }),
    }), owner);
  }]);
  invoice(108, "oils", "1042", [["oil", 6, 1010]]);
  invoice(77, "nour", "388", [["oilFilter", 6, 195], ["plugs", 2, 510]], true);
  invoice(50, "amana", "2217", [["padsA", 2, 970], ["oilFilter", 4, 225]]);
  invoice(18, "sharq", "905", [["battery", 2, 2880], ["freon", 4, 380]], true);
  invoice(5, "karim", "61", [["wiper", 4, 200], ["shock", 1, 1850]], false, "elantra");

  // Edits and deletions, so the log and the recycle list have something to show.
  jobs.push([27, 5, () => updateCustomer(customerIds.karim, customerSchema.parse({ ...customer("karim"), address: "الشيخ زايد، الجيزة", registeredAt: on(150) }), owner)]);
  jobs.push([10, 5, () => {
    const { id, parts: lines, labor, expenses, ...v } = getVisit(ids.taxi13);
    saveVisit(id, {
      vehicleId: v.vehicleId, visitDate: v.visitDate, mileage: v.mileage, complaint: v.complaint, diagnosis: v.diagnosis, repair: v.repair, technicianNotes: "حصل العميل على خصم على المصنعية", status: v.status, confirmMileage: false, checks: [],
      parts: lines.map((p) => ({ id: p.id, partId: p.partId, name: p.name, quantity: p.quantity, unitPrice: p.unitPrice, unitCost: p.unitCost, lifespanKm: p.lifespanKm, lifespanMonths: p.lifespanMonths, supplierName: p.supplier })),
      labor: labor.map((l) => ({ description: l.description, amount: 15000 })), expenses: expenses.map((e) => ({ description: e.description, amount: e.amount })),
    }, owner);
  }]);
  jobs.push([4, 5, () => { deletePart(parts.old, owner); deletePart(parts.wiper, owner); }]);
  jobs.push([3, 5, () => restore("part", parts.wiper, owner)]);
  jobs.push([3, 6, () => { deleteVehicle(cars.spare, owner); deleteCustomer(customerIds.extra, owner); }]);

  // A reading taken today pushes one oil change past its limit.
  jobs.push([0, 7, () => updateMileage(cars.elantra, 72500, false, owner)]);
  }

  for (const [ago, , fn] of jobs.sort((a, b) => b[0] - a[0] || a[1] - b[1])) await at(ago, fn);
  return { cars, parts };
}
