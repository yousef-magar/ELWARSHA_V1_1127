import "server-only";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { normalize } from "@/lib/text";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

export function dataDir() {
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_DIR || "./data");
}

type Handle = { sqlite: Database.Database; db: Db };
// Survives hot reload in development so we don't leak connections.
const holder = globalThis as unknown as { __elwarsha?: Handle };

function open(): Handle {
  mkdirSync(path.join(dataDir(), "uploads"), { recursive: true });
  const sqlite = new Database(path.join(dataDir(), "elwarsha.db"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  // Lets a search ignore spelling variants in text that has no normalised copy.
  sqlite.function("norm", { deterministic: true }, (v) => normalize(String(v ?? "")));
  const db = drizzle(sqlite, { schema });
  // Table rebuilds in migrations need FKs off; they are enforced for everything after.
  sqlite.pragma("foreign_keys = OFF");
  migrate(db, { migrationsFolder: path.join(/* turbopackIgnore: true */ process.cwd(), "drizzle") });
  sqlite.pragma("foreign_keys = ON");
  return { sqlite, db };
}

export function handle(): Handle {
  return (holder.__elwarsha ??= open());
}

export function getDb(): Db {
  return handle().db;
}

/** Runs fn atomically. Services call getDb() inside; better-sqlite3 has one synchronous connection. */
export function tx<T>(fn: () => T): T {
  return handle().sqlite.transaction(fn).immediate();
}
