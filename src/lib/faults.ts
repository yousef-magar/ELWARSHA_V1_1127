import { counted } from "@/lib/count";
import { daysBetween } from "./dates";
import { normalize } from "./text";

/** Words that point at the same system of the car. Matching is a hint for a person, never a diagnosis. */
const TOPICS: Record<string, string> = {
  فرامل: "فرامل مكابح فرمله فرمل تيل طنبوره طنابير ديسك دسك باكم ماستر abs",
  سخونة: "سخونه ارتفاع ترتفع سخنه سخن بيسخن تسخن بتسخن سخان حراره رادياتير ردياتير ثرموستات ترموستات طلمبه قربه مروحه تبريد",
  عفشة: "عفشه مساعد مساعدين مقص مقصات باره بيضه جلبه جلب كوبلن كبالن دركسيون مارشيدور مارشدور طقطقه تزييق تكتكه خبط ميزان زوايا ترصيص رعشه",
  كهرباء: "كهربا كهرباء بطاريه دينامو مارش سلف فيوز ضفيره كشاف كشافات لمبه نور انوار حساس كنتاك شحن",
  تكييف: "تكييف مكيف كمبروسر كومبروسر فريون بيبرد",
  فتيس: "فتيس دبرياج اسطوانه غيارات غيار نقلات جيربوكس كرونه",
  زيت: "زيت تهريب بيهرب جوان وش كارتير اويل سيل",
  إشعال: "بوجيه بوجيهات تقطيع بتقطع بيقطع تفتفه بتفتف مبينه موبينه رشاش رشاشات بخاخ بخاخات طرمبه بنزين عزم كتمه",
  موتور: "موتور محرك سير كاتينه بستم شنبر شنابر صباب صبابات دخان شكمان عادم",
  كاوتش: "كاوتش كاوتشات كوتش اطار جنط جنوط عجله عجل",
};
const TOPIC_OF = new Map(Object.entries(TOPICS).flatMap(([t, words]) => words.split(" ").map((w) => [w, t] as const)));
const COMMON = new Set("يصدر يظهر عندما منذ لا لم تعمل يعمل بسبب سابقا صوت صوته مشكله عطل عربيه سياره السياره بتاع بتاعه بتاعت فيه فيها علي عند وهو وهي لما مع من في الي عن بيعمل بتعمل بيطلع طالع جاي تغيير تغير غير كشف ضبط تصليح صيانه دوريه محتاج عايز شويه كتير تاني لسه ساعات احيانا بعد قبل اول ومش مش العميل بيقول طقم قطعه يمين شمال امامي خلفي قدام ورا".split(" "));

/** "والفرامل" and "بالفرامل" -> "فرامل" */
export function stem(word: string) {
  const w = normalize(word);
  const cut = w.replace(/^(?:وال|بال|فال|لل|ال)(?=.{3})/, "");
  if (cut !== w || TOPIC_OF.has(w)) return cut;
  const loose = w.replace(/^[وبفل](?=.{3})/, "");
  return TOPIC_OF.has(loose) ? loose : w;
}
function read(text: string) {
  const words = normalize(text).split(" ").map(stem).filter((w) => w.length > 2 && !COMMON.has(w));
  return { words: new Set(words), topics: new Set(words.map((w) => TOPIC_OF.get(w)).filter((t) => t !== undefined)) };
}
const overlap = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

export function sameFault(a: string, b: string) {
  const x = read(a), y = read(b);
  if (x.topics.size && y.topics.size) return overlap(x.topics, y.topics);
  return [...x.words].some((w) => w.length > 3 && y.words.has(w));
}

interface Past { id: number; visitDate: string; mileage: number; complaint: string; diagnosis: string | null; parts: { name: string }[] }
interface Fitted { id: number; visitId: number | null; partName: string }

/** Earlier visits about the same thing, and fitted parts that belong to it. */
export function relatedHistory<V extends Past, P extends Fitted>(complaint: string, visits: V[], installed: P[]) {
  if (!complaint.trim()) return { visits: [] as V[], parts: [] as P[] };
  const hits = visits.filter((v) => sameFault(complaint, v.complaint) || (!!v.diagnosis && sameFault(complaint, v.diagnosis)));
  const ids = new Set(hits.map((v) => v.id));
  return { visits: hits, // An oil filter changed during a brake job says nothing about the brakes.
    parts: installed.filter((p) => sameFault(complaint, p.partName) || (p.visitId !== null && ids.has(p.visitId) && !read(p.partName).topics.size)) };
}

export function monthsText(days: number, after = false) {
  return counted(Math.round(days / 30), "month", after);
}
/** "منذ 12 يومًا، وقطعت السيارة 850 كم" */
export function since(from: { at: string; km: number }, now: { at: string; km: number | null }) {
  const days = Math.max(0, daysBetween(from.at, now.at));
  const time = days === 0 ? "اليوم" : days < 60 ? `منذ ${counted(days, "day", true)}` : `منذ ${monthsText(days, true)}`;
  return now.km !== null && now.km > from.km ? `${time}، وقطعت السيارة ${(now.km - from.km).toLocaleString("en-US")} كم` : time;
}
