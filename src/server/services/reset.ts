import "server-only";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { dataDir, handle, tx } from "../db/client";
import { deleteBackups, holdBackups, safetyBackup } from "./backup";
import { log } from "./common";

/** Children before parents. Accounts, sessions and workshop settings are not here on purpose: they survive a reset. */
const TABLES = [
  "part_checks", "part_installations", "part_purchases", "invoice_items", "purchase_invoices", "visit_spare_parts", "labor_items", "visit_expenses",
  "vehicle_mileage_history", "maintenance_visits", "vehicles", "customers", "spare_parts", "suppliers", "uploads", "vehicle_catalog", "activity_log",
];

/** Empties the app. Unless the owner asked to lose the backups too, a fresh copy is taken first and a failure there stops everything. */
export async function resetAll(removeBackups: boolean, userId: number) {
  await holdBackups();
  if (!removeBackups) await safetyBackup();
  const { sqlite } = handle();
  const photos = tx(() => {
    const files = sqlite.prepare("select file_name from uploads").pluck().all() as string[];
    for (const t of TABLES) sqlite.prepare(`delete from ${t}`).run();
    // Numbers start from 1 again, except the log's: backups compare against it.
    sqlite.prepare("delete from sqlite_sequence where name not in ('activity_log', 'users')").run();
    return files;
  });
  for (const f of photos) await unlink(path.join(dataDir(), "uploads", path.basename(f))).catch(() => {});
  const removed = removeBackups ? await deleteBackups() : 0;
  // Deleted rows stay readable inside the file until it is rewritten.
  sqlite.exec("VACUUM");
  sqlite.pragma("wal_checkpoint(TRUNCATE)");
  log(userId, "delete", "settings", 0, removeBackups ? `إعادة تعيين البرنامج وحذف النسخ الاحتياطية (${removed})` : "إعادة تعيين البرنامج مع الاحتفاظ بالنسخ الاحتياطية");
  return { removed };
}
