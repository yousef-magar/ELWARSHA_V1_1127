const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** "٠١٠٫٥" -> "010.5" */
export function latinDigits(s: string) {
  return s
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
}

/** Folds the spelling variants Arabic typists mix freely, for matching only (never for display). */
export function normalize(s: string | null | undefined) {
  return latinDigits(s ?? "")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Digits only, Egyptian country code folded to a leading zero. */
export function normalizePhone(s: string) {
  const d = latinDigits(s).replace(/\D/g, "").replace(/^00/, "");
  return d.startsWith("20") && d.length === 12 ? `0${d.slice(2)}` : d;
}

/** Indexable text: words plus a space-less copy, so a plate typed "ا ب ج 123" matches "ابج123". */
export function searchable(...parts: (string | number | null | undefined)[]) {
  const words = normalize(parts.filter((p) => p != null && p !== "").join(" "));
  const tight = parts.map((p) => normalize(p == null ? "" : String(p)).replace(/ /g, "")).filter(Boolean);
  return ` ${words} ${[...new Set(tight)].join(" ")} `;
}
