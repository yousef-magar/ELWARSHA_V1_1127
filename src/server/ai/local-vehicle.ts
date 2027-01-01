import "server-only";
import path from "node:path";
import sharp from "sharp";
import { createWorker, PSM } from "tesseract.js";
import type { DraftFields, VehicleDraft } from "@/lib/drafts";
import { findVin, vinBrand, vinYear, type VinGuess } from "@/lib/vin";

/**
 * Free reading on this computer: nothing is sent anywhere. It reads the chassis number, takes the
 * brand and year from it, and estimates the paint colour. Arabic plates are left to the person:
 * Tesseract read none of our test plates' digits, and a wrong plate is worse than an empty box.
 */
const BUDGET = 25_000;
const VIN_SURE = 8;

// One reading at a time: recognition keeps a processor core busy.
let queue: Promise<unknown> = Promise.resolve();
export function readVehicleLocally(photos: Buffer[]): Promise<VehicleDraft> {
  const job = queue.then(() => read(photos));
  queue = job.catch(() => {});
  return job;
}

async function read(photos: Buffer[]): Promise<VehicleDraft> {
  const end = Date.now() + BUDGET;
  const found = await findVinIn(photos, end);
  const body = photos.find((_, i) => i !== found?.photo);
  const vin = found?.vin;
  const fields: DraftFields = {};
  const put = (k: "brand" | "year" | "color" | "vin", v: string | number | null | undefined) => { if (v) fields[k] = { value: String(v), uncertain: true }; };
  put("brand", vin && vinBrand(vin));
  put("year", vin && vinYear(vin, new Date().getFullYear()));
  put("color", body && (await paint(body)));
  put("vin", vin);

  const warnings: string[] = [];
  if (!vin) warnings.push("تعذّرت قراءة رقم الشاسيه. صوّره أفقيًا من مسافة قريبة وفي إضاءة جيدة، أو اكتبه من الصورة.");
  else if (vin.length !== 17) warnings.push(`عدد خانات رقم الشاسيه المقروء ${vin.length}، والمعتاد 17. راجعه على الصورة.`);
  warnings.push("اكتب رقم اللوحة والموديل من الصورة.");
  return { fields, warnings };
}

async function findVinIn(photos: Buffer[], end: number) {
  let best: (VinGuess & { photo: number }) | null = null;
  const langPath = path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int");
  const worker = await createWorker("eng", 1, { langPath, cacheMethod: "none", gzip: true });
  try {
    await worker.setParameters({ tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", user_defined_dpi: "150" });
    // The cheap treatment goes over every photo first, so a good photo is not kept waiting by a bad one.
    for (const [treat, mode] of PASSES) for (const [i, photo] of photos.entries()) {
      if (Date.now() > end) return best;
      await worker.setParameters({ tessedit_pageseg_mode: mode });
      const hit = findVin((await worker.recognize(await treat(photo))).data.text);
      if (hit && (!best || hit.score > best.score)) best = { ...hit, photo: i };
      if (best && best.score >= VIN_SURE) return best;
    }
    return best;
  } finally { await worker.terminate(); }
}

const gray = (photo: Buffer, size: number) => sharp(photo).rotate().grayscale().resize(size, size, { fit: "inside", withoutEnlargement: true });
const even = (size: number) => (photo: Buffer) => gray(photo, size).normalise().png().toBuffer();
/** Keeps only strokes darker (or lighter) than their surroundings; this is what makes stamped metal readable. */
const strokes = (size: number, sign: 1 | -1) => async (photo: Buffer) => {
  const { data: near, info } = await gray(photo, size).blur(2.5).raw().toBuffer({ resolveWithObject: true });
  const around = await sharp(near, { raw: info }).blur(size / 35).toColourspace("b-w").raw().toBuffer();
  const out = Buffer.alloc(near.length);
  for (let i = 0; i < out.length; i++) out[i] = sign * (around[i] - near[i]) > 12 ? 0 : 255;
  return sharp(out, { raw: info }).png().toBuffer();
};
const PASSES: [(photo: Buffer) => Promise<Buffer>, PSM][] = [
  [even(1800), PSM.SPARSE_TEXT], [strokes(1400, 1), PSM.SPARSE_TEXT], [even(1000), PSM.SPARSE_TEXT],
  [strokes(1400, -1), PSM.SPARSE_TEXT], [strokes(2000, 1), PSM.SPARSE_TEXT], [even(1800), PSM.SINGLE_BLOCK],
];

/** Most common paint-like colour in the middle of the photo. Light and dirt change it, hence always "check this". */
export async function paint(photo: Buffer) {
  const meta = await sharp(photo).rotate().resize(200, 200, { fit: "inside" }).toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = meta.info;
  const { data } = await sharp(meta.data).extract({ left: Math.round(W * 0.2), top: Math.round(H * 0.25), width: Math.round(W * 0.6), height: Math.round(H * 0.5) }).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const count: Record<string, number> = {};
  for (let i = 0; i < data.length; i += 3) { const c = name(data[i], data[i + 1], data[i + 2]); count[c] = (count[c] ?? 0) + 1; }
  const total = data.length / 3;
  const ranked = Object.entries(count).sort((a, b) => b[1] - a[1]);
  const NEUTRAL = ["أبيض", "أسود", "فضي", "رمادي"];
  const vivid = ranked.find(([c, n]) => !NEUTRAL.includes(c) && n / total > 0.25);
  return (vivid ?? ranked[0])[0];
}
function name(r: number, g: number, b: number) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const s = max ? d / max : 0, v = max / 255;
  if (v < 0.2) return "أسود";
  if (s < 0.18) return v > 0.82 ? "أبيض" : v > 0.55 ? "فضي" : v > 0.27 ? "رمادي" : "أسود";
  const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  if (h < 12 || h >= 335) return v < 0.5 ? "نبيتي" : "أحمر";
  if (h < 45) return s < 0.4 ? (v > 0.7 ? "بيج" : "بني") : v < 0.55 ? "بني" : h < 32 ? "برتقالي" : "ذهبي";
  if (h < 68) return s < 0.45 ? "بيج" : "أصفر";
  if (h < 170) return v < 0.4 ? "زيتي" : "أخضر";
  if (h < 260) return v < 0.45 ? "كحلي" : "أزرق";
  return "نبيتي";
}
