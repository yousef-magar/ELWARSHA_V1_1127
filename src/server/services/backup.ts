import "server-only";
import { copyFile, cp, link, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { today } from "@/lib/dates";
import { dataDir, handle } from "../db/client";
import { activityLog } from "../db/schema";

/**
 * Automatic backups. Every logged change (re)starts a short countdown; when the
 * workshop has been quiet for that long, one copy is taken. Nothing changed means
 * no copy, and a day of non-stop work still gets one every half hour.
 */
const QUIET = (Number(process.env.AUTO_BACKUP_MINUTES) || 5) * 60_000;
const LONGEST = 30 * 60_000;
const KEEP_LAST = 20;
const KEEP_DAYS = 30;
const OURS = /^\d{4}-\d\d-\d\dT[\d-]+Z(-auto)?$/;
const AUTO = /^\d{4}-\d\d-\d\dT[\d-]+Z-auto$/;

interface State { timer?: NodeJS.Timeout; since?: number; failing?: boolean; writing?: Promise<unknown> }
// Shared by every server bundle, and survives hot reload.
const holder = globalThis as unknown as { __elwarshaBackup?: State };
const state = (holder.__elwarshaBackup ??= {});

export const backupsDir = () => path.join(dataDir(), "backups");
const note = (userId: number | null, summary: string) => handle().db.insert(activityLog).values({ userId, action: "create", entity: "backup", entityId: 0, summary }).run();
/** The newest change that is worth a copy; backups' own entries don't count. */
const lastChange = () => (handle().sqlite.prepare("select coalesce(max(id), 0) n from activity_log where entity <> 'backup'").get() as { n: number }).n;
const infoOf = async (name: string): Promise<{ change: number } | null> => readFile(path.join(backupsDir(), name, "info.json"), "utf8").then((t) => JSON.parse(t)).catch(() => null);

/** Consistent online copy of the database plus every invoice photo. */
function write(auto: boolean) {
  const job = copy(auto);
  state.writing = job.catch(() => {});
  return job;
}
async function copy(auto: boolean) {
  const name = new Date().toISOString().replace(/[:.]/g, "-") + (auto ? "-auto" : "");
  const dir = path.join(backupsDir(), name);
  const change = lastChange();
  await mkdir(dir, { recursive: true });
  try {
    await handle().sqlite.backup(path.join(dir, "elwarsha.db"));
    const from = path.join(dataDir(), "uploads"), to = path.join(dir, "uploads");
    if (!auto) await cp(from, to, { recursive: true });
    else {
      // Photos are never rewritten, so frequent copies share them instead of filling the disk.
      await mkdir(to);
      for (const f of await readdir(from)) await link(path.join(from, f), path.join(to, f)).catch(() => copyFile(path.join(from, f), path.join(to, f)));
    }
    // Written last: an automatic copy without it was cut short and is ignored.
    await writeFile(path.join(dir, "info.json"), JSON.stringify({ change }));
  } catch (e) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
  return name;
}

export async function createBackup(userId: number) {
  const name = await write(false);
  note(userId, "نسخة احتياطية يدوية");
  return name;
}

/** Before a reset: cancels the countdown and waits for a copy already being written. */
export async function holdBackups() {
  clearTimeout(state.timer);
  state.since = undefined;
  await state.writing;
}
/** A manual-style copy, so it is never pruned. */
export const safetyBackup = () => write(false);
/** Removes every backup folder this app made, manual ones included, and nothing else. */
export async function deleteBackups() {
  const names = (await readdir(backupsDir()).catch(() => [] as string[])).filter((n) => OURS.test(n));
  for (const n of names) await rm(path.join(backupsDir(), n), { recursive: true, force: true, maxRetries: 3 });
  return names.length;
}

export async function listBackups() {
  const names = await readdir(backupsDir()).catch(() => [] as string[]);
  const rows = await Promise.all(names.map(async (name) => {
    const s = await stat(path.join(backupsDir(), name, "elwarsha.db")).catch(() => null);
    const auto = AUTO.test(name);
    const info = await infoOf(name);
    return s && (!auto || info) ? { name, auto, at: s.mtime.toISOString(), size: s.size, change: info?.change ?? -1 } : null;
  }));
  return rows.filter((r) => r !== null).sort((a, b) => b.name.localeCompare(a.name));
}

/** Names of automatic copies to drop: all but the latest few and the last one of each recent day. */
export function expired(names: string[], keepLast = KEEP_LAST, keepDays = KEEP_DAYS) {
  const autos = names.filter((n) => AUTO.test(n)).sort().reverse();
  const days = new Set<string>();
  return autos.filter((n, i) => {
    const d = today(new Date(n.replace(/^(.{10})T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z-auto$/, "$1T$2:$3:$4.$5Z")));
    const lastOfDay = !days.has(d) && days.size < keepDays;
    days.add(d);
    return i >= keepLast && !lastOfDay;
  });
}

const pending = async () => lastChange() > Math.max(0, ...(await listBackups()).map((b) => b.change));

/** Takes a copy if something changed since the last one. Manual copies are never removed. */
export async function autoBackup() {
  if (!(await pending())) return null;
  const name = await write(true);
  note(null, "نسخة احتياطية تلقائية");
  for (const old of expired(await readdir(backupsDir()))) await rm(path.join(backupsDir(), old), { recursive: true, force: true }).catch((e) => console.error("Old backup not removed", e));
  return name;
}

function arm(wait: number) {
  clearTimeout(state.timer);
  state.timer = setTimeout(async () => {
    state.since = undefined;
    try { await autoBackup(); state.failing = false; }
    catch (e) {
      console.error("Automatic backup failed", e);
      try { if (!state.failing) note(null, "فشلت النسخة الاحتياطية التلقائية. تحقق من المساحة المتاحة على القرص الصلب."); } catch { /* the database itself is unavailable */ }
      state.failing = true;
      arm(LONGEST);
    }
  }, wait);
  state.timer.unref();
}

/** Called for every logged change. */
export function noteChange() {
  state.since ??= Date.now();
  arm(Math.max(0, Math.min(QUIET, state.since + LONGEST - Date.now())));
}

/** On startup: covers changes made just before the app was closed. */
export async function resumeBackups() {
  if (await pending()) arm(10_000);
}
