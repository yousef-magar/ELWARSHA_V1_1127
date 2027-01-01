import { normalize } from "./text";
import { CATALOG, COLORS } from "./vehicles-catalog";

/** Workshop words in their usual Egyptian spelling. Whatever the workshop saves itself is added on top. */
const WORKSHOP = `فرامل تيل طقم فلتر زيت هواء هوا بنزين تكييف بوجيه بوجيهات موتور بطارية دينامو مارش ردياتير طلمبة مياه مية ثرموستات مساعد مساعدين مقص مقصات عفشة كوبلن دركسيون مارشيدور فتيس دبرياج أسطوانة سير كاتينة جوان كاوتش جنط جنوط شكمان كشاف كشافات مراية مرايات إكصدام رفرف كبوت زجاج مساحات حساس حساسات كمبروسر فريون مروحة سخونة تهريب تسريب طقطقة تزييق رعشة تقطيع تفتفة ضعف عزم كهرباء ضفيرة كمبيوتر لمبة إنذار ميزان زوايا ترصيص طنابير ديسك ماستر خرطوم خراطيم سوست بلي رولمان جلب مقصات كرونة عمرة بستم شنابر صبابات صمامات رشاشات طرمبة تنضيف تنظيف تغيير تركيب ضبط كشف إصلاح تصليح مصنعية خراطة سمكرة دوكو لحام ونش شحن تفويل مستوى صيانة دورية حرارة دخان اهتزاز صوت خبط أمامي خلفي يمين شمال العميل السيارة العربية أصلي استيراد مستعمل فوانيس فانوس باكم غيارات نقلات أوتوماتيك مانيوال`;
/** Everyday words close enough to a workshop word to be mistaken for it. */
const EVERYDAY = `محرك مكابح يصدر تصدر يظهر تظهر عندما منذ تعمل يعمل بسبب سابقا ارتفاع ترتفع ضعيفة منتهية استبدال فحص كهربا رادياتير إشارة كلتش كرنك باور بيعمل بتعمل بيطلع بتطلع بيقول بتقول عايز عايزة محتاج محتاجة كويس كويسة شوية كتير قليل النهارده امبارح دلوقتي بعدين قبل بعد لما علشان عشان لسه تاني تانية مرة ساعات أحيانا دايما ماشي ماشية واقف واقفة جديد جديدة قديم قديمة كبير صغير عالي واطي سريع بطيء فجأة أول آخر بيقف بتقف بيمشي بتمشي شغال شغالة عطلان عطلانة مشكلة مشاكل بسيط بسيطة الطريق السرعة الصبح بالليل جنيه محل شركة مؤسسة متجر قطع غيار قطعة أخرى هيكل إضاءة وتعليق وسوائل وجنوط ودبرياج فلاتر زيوت تبريد بيسخن بتسخن بيهرب بتهرب بيقطع بتقطع بيفصل بتفصل بيتهز بتتهز بيصفر بتصفر نزل ركب غيرنا ركبنا كشفنا ضبطنا نضفنا فحص سليم تالف تالفة مكسور مكسورة وبعد ومحتاج سلك سلوك حمار مسمار مسامير صوتها صوته حركة ناحية الباب الشباك الكرسي داخل خارج برة جوه تحت فوق قدام ورا`;

const split = (s: string) => s.split(/\s+/).filter(Boolean);
/** normalised word -> spelling to offer; an empty spelling is known but never offered */
type Words = Map<string, string>;
function build(offer: Iterable<string>, accept: Iterable<string> = []): Words {
  const m: Words = new Map();
  for (const w of accept) m.set(normalize(w), "");
  for (const w of offer) if (normalize(w)) m.set(normalize(w), w);
  return m;
}
const BASE = build(split(WORKSHOP), split(EVERYDAY));
export const freeWords = (own: string[] = []): Words => build([...split(WORKSHOP), ...own.flatMap(split)], split(EVERYDAY));
export const listWords = (names: string[]): Words => build(names.flatMap(split));

/** Edits needed to turn a into b, a swap of neighbours counting once. Stops caring past 2. */
function distance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

const PREFIX = /^(?:وال|بال|فال|ال|لل|[وبفل])(?=.{3})/;
function fixWord(raw: string, words: Words): string | null {
  const w = normalize(raw);
  if (w.length < 4 || !/^[\u0600-\u06FF]+$/.test(w) || words.has(w)) return null;
  const prefix = w.match(PREFIX)?.[0] ?? "";
  if (prefix && (words.has(w.slice(prefix.length)) || (prefix.length > 2 && words.has(w.slice(1))))) return null;
  const tries = prefix ? [["", w], [prefix, w.slice(prefix.length)]] : [["", w]];
  let best: { score: number; text: string } | null = null;
  for (const [pre, core] of tries) {
    if (core.length < 4) continue;
    for (const [key, spelling] of words) {
      if (!spelling || key.length < 4) continue;
      const score = distance(core, key);
      // Short words with a swapped-in letter are usually just a different word.
      if (score > (core.length >= 6 && key.length >= 7 ? 2 : 1) || (core.length < 5 && core.length === key.length && [...core].sort().join() !== [...key].sort().join())) continue;
      if (!best || score < best.score) best = { score, text: pre + spelling };
    }
  }
  return best?.text ?? null;
}

/** The text with likely typos corrected, or null when nothing looks wrong. Only ever a suggestion. */
export function didYouMean(text: string, words: Words = BASE): string | null {
  let changed = false;
  const out = text.replace(/[^\s،,.؛:()/]+/g, (w) => { const f = fixWord(w, words); if (f) changed = true; return f ?? w; });
  return changed ? out : null;
}

export interface Listed { brand: string; model: string }
const alias = (value: string, options: [string, string[]][]) => options.find(([name, others]) => name !== value && others.some((a) => normalize(a) === normalize(value)))?.[0] ?? null;
export const brandNames = (custom: Listed[]) => [...new Set([...CATALOG.map((b) => b.brand), ...custom.map((c) => c.brand)])];
export const modelNames = (brand: string, custom: Listed[]) => [...new Set([...Object.keys(CATALOG.find((b) => b.brand === brand)?.models ?? {}), ...custom.filter((c) => c.model && normalize(c.brand) === normalize(brand)).map((c) => c.model)])];
export const suggestBrand = (v: string, custom: Listed[]) => alias(v, CATALOG.map((b) => [b.brand, b.aliases])) ?? didYouMean(v, listWords(brandNames(custom)));
export const suggestModel = (v: string, brand: string, custom: Listed[]) => alias(v, Object.entries(CATALOG.find((b) => b.brand === brand)?.models ?? {})) ?? didYouMean(v, listWords(modelNames(brand, custom)));
export const suggestColor = (v: string) => didYouMean(v, build(COLORS, ["غامق", "فاتح", "ميتالك", "لؤلؤي", "مطفي"]));
