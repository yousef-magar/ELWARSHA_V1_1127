const TZ = process.env.WORKSHOP_TZ || "Africa/Cairo";

/** Today as YYYY-MM-DD in workshop time. Call on the server and pass down. */
export function today(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function isDate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = utc(s);
  return !Number.isNaN(d.getTime()) && iso(d) === s;
}

export function addDays(d: string, n: number) {
  const x = utc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}

/** Clamps to month end: 31 Jan + 1 month = 28/29 Feb. */
export function addMonths(d: string, n: number) {
  const x = utc(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return iso(x);
}

export const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
export const monthStart = (d: string) => `${d.slice(0, 7)}-01`;

/** The UTC instant a workshop day begins, for filtering timestamps. */
export function dayStart(d: string) {
  const base = utc(d).getTime();
  for (let h = -14; h <= 14; h++) { const t = new Date(base + h * 3_600_000); if (today(t) === d) return t.toISOString(); }
  return new Date(base).toISOString();
}

const LOCALE = "ar-EG-u-nu-latn";
const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat(LOCALE, { month: "short", timeZone: "UTC" });
const stampFmt = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Cairo" });

const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit", timeZone: TZ });
export const formatTime = (s: string) => timeFmt.format(new Date(s));
export const formatDate = (d: string) => dateFmt.format(utc(d.slice(0, 10)));
export const formatMonth = (ym: string) => monthFmt.format(utc(`${ym.slice(0, 7)}-01`));
export const formatStamp = (s: string) => stampFmt.format(new Date(s));
