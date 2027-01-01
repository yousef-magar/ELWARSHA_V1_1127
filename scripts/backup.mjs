// Consistent copy of the database and invoice photos. Safe to run while the app is running.
import Database from "better-sqlite3";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";

try { process.loadEnvFile(".env.local"); } catch { /* defaults are fine */ }
const data = path.resolve(process.env.DATA_DIR || "./data");
const dir = path.join(data, "backups", new Date().toISOString().replace(/[:.]/g, "-"));
const db = new Database(path.join(data, "elwarsha.db"), { readonly: true, fileMustExist: true });
await mkdir(dir, { recursive: true });
await db.backup(path.join(dir, "elwarsha.db"));
db.close();
await cp(path.join(data, "uploads"), path.join(dir, "uploads"), { recursive: true });
console.log(`Backup written to ${dir}`);
