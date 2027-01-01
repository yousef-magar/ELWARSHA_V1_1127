import type { DraftFields, FieldKey, Intent, VoiceAction } from "./drafts";
import { latinDigits } from "./text";
import { CATALOG, COLORS } from "./vehicles-catalog";

/**
 * Offline parser for Egyptian Arabic workshop phrases. It is deliberately modest:
 * it fills what it recognises, marks guesses as uncertain, and leaves the rest
 * to the person on the review screen.
 */

/** Same-length folding, so an index in the folded string is valid in the original. */
const fold = (s: string) => s.toLowerCase().replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي");
const clean = (s: string) => latinDigits(s).replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/(\d)[,،](?=\d{3}\b)/g, "$1").replace(/\s+/g, " ").trim();

const UNITS: Record<string, number> = {
  صفر: 0, واحد: 1, اتنين: 2, اثنين: 2, تلاته: 3, ثلاثه: 3, تلات: 3, اربعه: 4, اربع: 4, خمسه: 5, خمس: 5, سته: 6, ست: 6, سبعه: 7, سبع: 7, تمانيه: 8, ثمانيه: 8, تمن: 8, تسعه: 9, تسع: 9, عشره: 10, عشر: 10,
  حداشر: 11, احداشر: 11, اتناشر: 12, تلتاشر: 13, اربعتاشر: 14, خمستاشر: 15, ستاشر: 16, سبعتاشر: 17, تمنتاشر: 18, تسعتاشر: 19,
  عشرين: 20, تلاتين: 30, ثلاثين: 30, اربعين: 40, خمسين: 50, ستين: 60, سبعين: 70, تمانين: 80, ثمانين: 80, تسعين: 90,
  ميه: 100, مايه: 100, ميت: 100, ميتين: 200, مايتين: 200, تلتميه: 300, تلاتميه: 300, ثلاثمايه: 300, ربعميه: 400, اربعمايه: 400, خمسميه: 500, خمسمايه: 500, ستميه: 600, ستمايه: 600, سبعميه: 700, سبعمايه: 700, تمنميه: 800, تمانميه: 800, ثمانمايه: 800, تسعميه: 900, تسعمايه: 900,
};
const THOUSANDS = new Set(["الف", "الاف", "تلاف", "تالاف"]);

/** "مية وعشرين ألف" -> "120000", "120 ألف" -> "120000". Lone words like "واحد" are left alone. */
export function numbersToDigits(input: string) {
  const words = input.split(" ");
  const out: string[] = [];
  const unit = (w: string) => (/^\d+(\.\d+)?$/.test(w) ? Number(w) : Object.hasOwn(UNITS, w) ? UNITS[w] : null);
  for (let i = 0; i < words.length; ) {
    const first = fold(words[i]);
    const isDigits = /^\d+(\.\d+)?$/.test(first);
    const u = unit(first);
    if (u === null && !["الف", "الفين"].includes(first)) { out.push(words[i++]); continue; }
    let total = 0;
    let current = 0;
    let j = i;
    let sawThousand = false;
    if (first === "الفين") { total = 2000; sawThousand = true; } else if (first === "الف") { total = 1000; sawThousand = true; } else current = u!;
    for (j = i + 1; j < words.length; j++) {
      const w = fold(words[j]);
      const tail = w.startsWith("و") ? w.slice(1) : null;
      if (THOUSANDS.has(w) && !sawThousand && current > 0) { total += current * 1000; current = 0; sawThousand = true; }
      else if (tail === "نص" && sawThousand) total += 500;
      else if (tail === "ربع" && sawThousand) total += 250;
      else if (tail && unit(tail) !== null && (!/^\d/.test(tail) || sawThousand)) current += unit(tail)!;
      else if (tail === "الف") { total += 1000; sawThousand = true; }
      else break;
    }
    // Keep literal digit strings (phones, years) exactly as spoken, and single small words as words.
    if (j === i + 1 && (isDigits || (!sawThousand && u! < 20))) out.push(words[i]);
    else out.push(String(total + current));
    i = j;
  }
  return out.join(" ");
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";

class Phrase {
  folded: string;
  constructor(public text: string) { this.folded = fold(text); }
  has(re: RegExp) { return re.test(this.folded); }
  /** Returns the named/first group, sliced from the original spelling. */
  grab(source: string) {
    const m = new RegExp(source, "du").exec(this.folded);
    const span = m?.indices?.[1];
    return span ? this.text.slice(span[0], span[1]).replace(/^[\s،,.:]+|[\s،,.:]+$/g, "") : "";
  }
}

const word = (alts: string) => `${B}(?:${alts})${E}`;
const YEAR = `${B}((?:19[5-9]|20[0-4])\\d)${E}`;
const CURRENCY = "جنيه|جنيها|ج|egp|pounds?";

function findVehicle(p: Phrase) {
  const hit = (names: string[]) => names.some((n) => new RegExp(`${B}(?:و|ال|لل|ل|ب)?${esc(fold(n))}${E}`, "u").test(p.folded));
  const year = p.grab(YEAR);
  let brand = "";
  let model = "";
  let certain = true;
  for (const b of CATALOG) {
    if (hit([b.brand, ...b.aliases])) brand = b.brand;
    for (const [m, aliases] of Object.entries(b.models)) {
      // Purely numeric models collide with prices, so they need the brand beside them.
      if (/^\d+$/.test(m) && !hit([b.brand, ...b.aliases])) continue;
      if (hit([m, ...aliases])) { model = m; if (!brand) { brand = b.brand; certain = false; } }
    }
    if (model) break;
  }
  return { brand, model, year, certain };
}

const STOP_NAME = "رقم|ورقم|تليفون|تليفونه|وتليفونه|موبايل|موبايله|نمره|ونمرته|ساكن|وساكن|عنوانه|وعنوانه|عنوان|شغال|وشغال|بيشتغل|وبيشتغل|وظيفته|ووظيفته";
const until = (stops: string) => `(.+?)(?=\\s+(?:${stops})${E}|[،,.]|$)`;

function parseClause(raw: string): VoiceAction | null {
  const p = new Phrase(raw);
  const fields: DraftFields = {};
  const set = (k: FieldKey, value: string, uncertain = false) => { if (value) fields[k] = { value, uncertain }; };
  const done = (intent: Intent): VoiceAction | null => ({ intent, fields });

  if (p.has(new RegExp(word("قارن|قارنلي|مقارنه|compare"), "u"))) {
    set("query", p.grab(`(?:سعر|اسعار|price of)\\s+(.+?)(?=\\s+(?:بين|عند|في|من|between)${E}|[،,.؟?]|$)`) || p.grab(`(?:قارن|قارنلي|مقارنه)\\s+(.+)`), false);
    return done("compare_price");
  }
  if (p.has(/(?:اخر|السابقه)\s+(?:صيانه|زياره)|last (?:visit|service)/u)) {
    const v = findVehicle(p);
    set("query", p.grab(`(?:للعربيه|لعربيه|للسياره|لسياره|عربيه|سياره|ل)\\s+(.+)`) || [v.model, v.year].filter(Boolean).join(" "), true);
    return done("show_last_visit");
  }
  const notes: [FieldKey, string][] = [["complaint", "الشكوي|شكوي العميل|شكوي|العميل بيشتكي من|بيشتكي من"], ["diagnosis", "التشخيص|تشخيص|العطل"], ["repair", "الاصلاح|تم اصلاح|الاعمال|اتعمل"], ["notes", "ملاحظه|ملاحظات"]];
  for (const [key, alts] of notes) {
    const v = p.grab(`^(?:سجل\\s+|و)?(?:${alts})${E}\\s*:?\\s*(.+)`);
    if (v) { set(key, v); return done("visit_notes"); }
  }

  const amount = p.grab(`(?:بسعر|بمبلغ|سعره|سعرها|بتمن|price|for)\\s+(\\d+(?:\\.\\d+)?)`) || p.grab(`${B}ب?(\\d+(?:\\.\\d+)?)\\s*(?:${CURRENCY})${E}`);

  if (p.has(new RegExp(word("مصنعيه|المصنعيه|labor|labour"), "u"))) {
    const value = amount || p.grab(`${B}(\\d+(?:\\.\\d+)?)${E}`);
    set("amount", value, !amount);
    const d = p.grab(`(?:مصنعيه|labou?r)\\s+(?!\\d|ب\\d|بسعر|بمبلغ|قيمتها)(.+?)(?=\\s+(?:ب?\\d|بسعر|بمبلغ|قيمتها)|[،,.]|$)`);
    set("description", d || "مصنعية", !d);
    return done("add_labor");
  }

  const phone = (p.grab(`((?:\\+?20\\s*|0)1[\\d\\s-]{8,14}\\d)`) || p.grab(`(?:رقم|رقمه|تليفونه|تليفون|موبايله|موبايل)\\s+(\\d[\\d\\s-]{5,}\\d)`)).replace(/[\s-]/g, "");
  if (phone || p.has(new RegExp(word("عميل|زبون|customer"), "u"))) {
    const name = p.grab(`(?:اسمه|اسمها|اسم العميل|بااسم|باسم|named|اسم)\\s+${until(STOP_NAME)}`) || p.grab(`(?:عميل|زبون|customer)\\s+(?:جديد\\s+|new\\s+)?${until(STOP_NAME)}`);
    set("name", name);
    set("phone", phone, phone !== "" && !/^(?:0|\+?20)1[0125]\d{8}$/.test(phone));
    set("address", p.grab(`(?:ساكن في|ساكن|عنوانه|العنوان|عنوان)\\s+${until("رقم|ورقم|تليفونه|وشغال|شغال|بيشتغل|وبيشتغل|وظيفته|ووظيفته")}`));
    set("occupation", p.grab(`(?:شغال|بيشتغل|وظيفته)\\s+${until("رقم|ورقم|تليفونه|وساكن|ساكن|وعنوانه|عنوانه")}`));
    return done("create_customer");
  }

  const v = findVehicle(p);
  const km = p.grab(`(?:العداد|عداد|عدادها|قراءه)(?:\\s+(?:العربيه|السياره|عند|بتاعها|الحالي|قاري))*\\s+(\\d+)`) || p.grab(`${B}(\\d+)\\s*(?:كيلو|كم|km)`);
  const saysVehicle = p.has(new RegExp(word("عربيه|العربيه|سياره|السياره|car|vehicle"), "u"));
  const plate = p.grab(`(?:لوحه|لوحتها|نمرتها|نمره|plate)\\s+(?:رقم\\s+)?${until("لون|لونها|ولونها|موديل|عداد|والعداد|عدادها")}`);

  if (!amount && km && !v.model && !v.brand) { set("mileage", km); return done("update_mileage"); }
  if (!amount && (v.brand || v.model || saysVehicle)) {
    set("brand", v.brand, !v.certain);
    set("model", v.model);
    set("year", v.year);
    const color = COLORS.find((c) => p.has(new RegExp(`${B}${fold(c)}(?:ه|ا)?${E}`, "u")));
    set("color", color ?? p.grab(`(?:لون|لونها)\\s+(\\S+)`), !color);
    set("plate", plate, true);
    set("mileage", km);
    return Object.keys(fields).length ? done("create_vehicle") : null;
  }

  const verb = p.has(new RegExp(`^${word("ضيف|اضف|سجل|اشتريت|ركب|ركبت|حط|add|قطعه")}`, "u"));
  if (amount || verb) {
    const catalogWords = [...CATALOG.flatMap((b) => [b.brand, ...b.aliases, ...Object.entries(b.models).flatMap(([m, a]) => [m, ...a])])].filter((w) => !/^\d+$/.test(w)).map((w) => esc(fold(w))).join("|");
    const lead = `^(?:(?:ضيف|اضف|سجل|اشتريت|ركبت|ركب|حط|add|an?|قطعه غيار|قطعه|عدد)\\s+)*(?:\\d+\\s+)?`;
    const stops = `\\s+(?:لعربيه|للعربيه|لسياره|للسياره|عربيه|سياره|بسعر|بمبلغ|سعره|سعرها|بتمن|من|موديل|ماركه|عدد|for|from|purchased|ب?\\d+(?:\\.\\d+)?\\s*(?:${CURRENCY}))${E}|\\s+(?:لل|ل|ال)?(?:${catalogWords})${E}|\\s+${B}(?:19[5-9]|20[0-4])\\d${E}|[،,.]|$`;
    set("name", p.grab(`${lead}(.+?)(?=${stops})`));
    if (!fields.name) return null;
    set("partBrand", p.grab(`ماركه\\s+(\\S+)`));
    set("compatibleVehicle", [v.brand && !v.certain ? "" : v.brand, v.model, v.year].filter(Boolean).join(" "));
    set("price", amount);
    const q = p.grab(`عدد\\s+(\\d+)`) || p.grab(`^(?:(?:ضيف|اضف|سجل|اشتريت|ركبت|ركب|add)\\s+)(\\d+)\\s`);
    set("quantity", q || "1");
    set("supplier", p.grab(`(?:من محل|من عند|من متجر|من|from)\\s+(.+?)(?=(?:'s)?\\s+(?:بسعر|بمبلغ|ب?\\d|لعربيه|بتاريخ|store|shop)|[،,.]|'s|$)`));
    return done("add_part");
  }
  return null;
}

export function parseVoice(transcript: string): VoiceAction[] {
  const text = numbersToDigits(clean(transcript));
  // A new command starts after punctuation, or at "و" + a command verb or topic.
  const clauses = text
    .split(/[،؛\n.](?!\d)|,(?!\s*(?:purchased|from))\s|\s+(?=و(?:ضيف|اضف|أضف|سجل|المصنعية|مصنعية|الشكوى|التشخيص|قارن|اعرض|عداد)(?:\s|$))/u)
    .map((c) => c.trim().replace(/^و(?=(?:ضيف|اضف|أضف|سجل|المصنعية|مصنعية|الشكوى|التشخيص|قارن|اعرض|عداد)(?:\s|$))/u, ""))
    .filter(Boolean);
  const actions: VoiceAction[] = [];
  for (const c of clauses) {
    const a = parseClause(c);
    const last = actions.at(-1);
    if (!a) continue;
    // "ضيف عربية لانسر، لون فضي" and "عميل أحمد، رقمه 010..." continue the same record.
    const same = last && last.intent === a.intent && a.intent !== "add_part" && a.intent !== "add_labor" && Object.keys(a.fields).every((k) => !(k in last.fields));
    const kmForNewCar = last?.intent === "create_vehicle" && a.intent === "update_mileage" && !last.fields.mileage;
    if (same || kmForNewCar) Object.assign(last!.fields, a.fields);
    else actions.push(a);
  }
  return actions.slice(0, 6);
}
