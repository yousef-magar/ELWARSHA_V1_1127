import "server-only";
import { counted } from "@/lib/count";
import { and, count, desc, eq, gte, like, lt, ne, sql, type Column, type SQL } from "drizzle-orm";
import { normalize, normalizePhone } from "@/lib/text";
import { getDb } from "../db/client";
import { activityLog, settings, users } from "../db/schema";
import { addDays, dayStart, isDate } from "@/lib/dates";
import type { SettingsInput } from "@/lib/schemas";
import { noteChange } from "./backup";
import { changed, km, type Change } from "./changes";

export const PAGE_SIZE = 20;
export interface Page<T> { rows: T[]; total: number; page: number; pages: number }
export function paged<T>(rows: T[], total: number, page: number): Page<T> {
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}
export const offset = (page: number) => (Math.max(1, page) - 1) * PAGE_SIZE;

/** Every word must appear in at least one of the columns. */
export function matches(q: string | undefined, ...cols: Column[]): SQL | undefined {
  const raw = (q ?? "").trim();
  if (!raw) return undefined;
  const words = /^[+\d٠-٩\s-]{7,}$/.test(raw) ? [normalizePhone(raw)] : normalize(raw).split(" ").filter(Boolean);
  if (!words.length) return sql`0`;
  return and(...words.map((w) => sql`(${sql.join(cols.map((c) => like(c, `%${w}%`)), sql` or `)})`));
}

export type Entity = "customer" | "vehicle" | "visit" | "part" | "supplier" | "invoice" | "user" | "settings" | "catalog" | "backup";
export function log(userId: number | null, action: typeof activityLog.$inferInsert.action, entity: Entity, entityId: number, summary: string, details: Change[] | null = null) {
  getDb().insert(activityLog).values({ userId, action, entity, entityId, summary, details }).run();
  noteChange();
}

export function recentActivity(limit = 8) {
  return getDb()
    .select({
      id: activityLog.id, action: activityLog.action, entity: activityLog.entity, entityId: activityLog.entityId,
      summary: activityLog.summary, createdAt: activityLog.createdAt, user: users.name,
    })
    .from(activityLog)
    .leftJoin(users, sql`${users.id} = ${activityLog.userId}`)
    .where(ne(activityLog.entity, "backup"))
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id))
    .limit(limit)
    .all();
}

export interface HistoryFilter { q?: string; page?: number; entity?: string; user?: string; from?: string; to?: string }
/** The full log, newest first. */
/** Entries written before the wording was revised. The log itself is never edited, only shown in the current wording. */
const REWORDED: Record<string, string> = {
  "لسه شغالة": "ما زالت تعمل", "اتغيرت بره": "استُبدلت خارج الورشة", "عطلت": "تعطّلت", "اتغيرت": "تغيّرت", "مقفولة": "متوقفة", "شغال": "نشط", "التليفون": "الهاتف", "كلمة السر": "كلمة المرور", "جاري العمل": "قيد العمل",
  "في الانتظار": "قيد الانتظار", "في انتظار قطع غيار": "بانتظار قطع غيار", "يدوي": "يدويًا", "العمر بالشهور": "العمر بالأشهر", "الأعمال اللي تمت": "الأعمال المنفّذة", "التذكير قبلها بالكيلومتر": "حد التذكير بالكيلومتر", "التذكير قبلها بالأيام": "حد التذكير بالأيام",
};
const reworded = (s: string) => REWORDED[s] ?? s.replace(/(^|عمر )(\d+) (يوم|شهر)$/, (_, before: string, n: string, unit: string) => `${before}${counted(Number(n), unit === "يوم" ? "day" : "month")}`);
const rewordedSummary = (s: string) => s.replace(/^إضافة للستة العربيات:/, "إضافة إلى قائمة السيارات:").replace(/^شيل من لستة العربيات:/, "إزالة من قائمة السيارات:").replace(/: (في الانتظار|جاري العمل|في انتظار قطع غيار)$/, (_, status: string) => `: ${reworded(status)}`);

export function history({ q, page = 1, entity, user, from, to }: HistoryFilter) {
  const db = getDb();
  const words = normalize(q ?? "").split(" ").filter(Boolean);
  const where = and(
    ...words.map((w) => sql`instr(norm(${activityLog.summary} || ' ' || coalesce(${activityLog.details}, '')), ${w}) > 0`),
    entity ? eq(activityLog.entity, entity) : undefined, Number(user) ? eq(activityLog.userId, Number(user)) : undefined,
    from && isDate(from) ? gte(activityLog.createdAt, dayStart(from)) : undefined, to && isDate(to) ? lt(activityLog.createdAt, dayStart(addDays(to, 1))) : undefined,
  );
  const rows = db
    .select({ id: activityLog.id, action: activityLog.action, entity: activityLog.entity, entityId: activityLog.entityId, summary: activityLog.summary, details: activityLog.details, createdAt: activityLog.createdAt, user: users.name })
    .from(activityLog).leftJoin(users, eq(users.id, activityLog.userId)).where(where).orderBy(desc(activityLog.createdAt), desc(activityLog.id)).limit(PAGE_SIZE).offset(offset(page)).all();
  const shown = rows.map((r) => ({ ...r, summary: rewordedSummary(r.summary), details: r.details && r.details.map((d) => ({ label: reworded(d.label), from: d.from && reworded(d.from), to: d.to && reworded(d.to) })) }));
  return paged(shown, db.select({ n: count() }).from(activityLog).where(where).get()!.n, page);
}

const DEFAULTS = { workshopName: "ELWARSHA", phone: null as string | null, address: null as string | null, warnKm: 1000, warnDays: 30 };
export type Settings = typeof DEFAULTS;

export function getSettings(): Settings {
  const stored = Object.fromEntries(getDb().select().from(settings).all().map((r) => [r.key, JSON.parse(r.value)]));
  return { ...DEFAULTS, ...stored };
}
export function saveSettings(input: Partial<SettingsInput>, userId: number | null = null) {
  const before = getSettings();
  for (const [key, v] of Object.entries(input)) {
    const value = JSON.stringify(v ?? null);
    getDb().insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
  }
  const now = { ...before, ...input };
  const details = changed<Settings>({ workshopName: "اسم الورشة", phone: "الهاتف", address: "العنوان", warnKm: ["حد التذكير بالكيلومتر", km], warnDays: ["حد التذكير بالأيام", (n) => counted(n, "day")] }, before, now);
  if (details.length) log(userId, "update", "settings", 0, "تعديل الإعدادات", details);
}
