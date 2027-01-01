/** Maker codes (first three characters of a VIN) seen on cars in Egypt. Unlisted codes give no brand. */
const MAKERS: Record<string, string> = {
  ميتسوبيشي: "JMY JMB JA3 JA4 MMB MMC", تويوتا: "JTD JTE JTF JTG JTH JTJ JTK JTL JTM JTN JT1 JT2 JT3 JT4 SB1 NMT MR0 MR1 MR2 MHF AHT VNK 2T1 4T1 5YF 5TD",
  هيونداي: "KMH KMF KMJ TMA NLH MAL Z94 5NP 5NM", نيسان: "JN1 JN8 JN6 SJN VSK 3N1 5N1 1N4 MNT MDH", كيا: "KNA KNB KNC KND KNE KNH U5Y U6Y 5XX",
  شيفروليه: "KL1 1G1 2G1 3G1 1GC 1GN MMU", دايو: "KLA", هوندا: "JHM JHL SHH SHS 1HG 2HG NLA MRH LUC", رينو: "VF1 UU1 X7L", فيات: "ZFA NM4", سكودا: "TMB",
  "فولكس فاجن": "WVW WV1 WV2 WVG 3VW AAV", بيجو: "VF3 VR3", أوبل: "W0L W0V", مرسيدس: "WDB WDC WDD W1K W1N W1V", "بي إم دبليو": "WBA WBS WBY WBX", "إم جي": "LSJ SDP",
  شيري: "LVV LVT", "بي واي دي": "LGX LC0", لادا: "XTA", سوزوكي: "JS2 JS3 JS4 JSA TSM MA3 MBH", فورد: "WF0 1FA 1FM 3FA NM0", سيات: "VSS", جيب: "1J4 1J8 1C4 3C4",
};
const BRAND_OF = new Map(Object.entries(MAKERS).flatMap(([brand, codes]) => codes.split(" ").map((c) => [c, brand] as const)));
export const vinBrand = (vin: string) => BRAND_OF.get(vin.slice(0, 3)) ?? null;

const YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789";
/** Only for makers known to write the model year in place 10; others use that place for something else. */
const WRITES_YEAR = /^(?:K[LMN]|L|[1-5]|TMA|TMB|NLH|U5Y|Z94|VSS|WVW|WVG|W0L)/;
export function vinYear(vin: string, thisYear: number) {
  const i = YEAR_CODES.indexOf(vin[9]);
  if (vin.length !== 17 || i < 0 || !WRITES_YEAR.test(vin)) return null;
  let y = 1980 + i;
  while (y + 30 <= thisYear + 1) y += 30;
  return y;
}

const DIGIT_LIKE: Record<string, string> = { S: "5", B: "8", Z: "2", G: "6", D: "0", T: "7", A: "4" };
/** O, I and Q are never used in a VIN, and its last four places are digits. */
const tidy = (s: string) => {
  const v = s.replace(/[OQ]/g, "0").replace(/I/g, "1");
  return v.length === 17 ? v.slice(0, 13) + v.slice(13).replace(/[SBZGDTA]/g, (c) => DIGIT_LIKE[c]) : v;
};

export interface VinGuess { vin: string; score: number }
/** The most VIN-like run of characters in recognised text, or null. */
export function findVin(text: string): VinGuess | null {
  let best: VinGuess | null = null;
  const offer = (raw: string, whole: boolean) => {
    const vin = tidy(raw);
    const digits = vin.replace(/\D/g, "").length;
    if (digits < 5 || digits > 15) return;
    const known = vinBrand(vin) !== null;
    const tail = /\d{4}$/.test(vin);
    const full = vin.length === 17;
    if (full ? !tail || (!known && !whole) : !known) return;
    const score = (full ? 4 : 0) + (known ? 3 : 0) + (tail ? 1 : 0) + (whole ? 1 : 0);
    if (!best || score > best.score) best = { vin, score };
  };
  for (const line of text.toUpperCase().split("\n")) {
    const tokens = line.split(/[^A-Z0-9]+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      let run = "";
      for (let j = i; j < tokens.length && run.length < 22; j++) {
        run += tokens[j];
        if (run.length >= 15 && run.length <= 19) offer(run, true);
        for (let k = 1; run.length - k >= 17 && k <= 5; k++) { offer(run.slice(k, k + 17), false); }
        if (run.length > 17) offer(run.slice(0, 17), false);
      }
    }
  }
  return best;
}
