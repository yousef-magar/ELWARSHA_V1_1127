import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { normalize } from "@/lib/text";
import { CATALOG } from "@/lib/vehicles-catalog";
import { getDb } from "../db/client";
import { spareParts, suppliers, vehicleCatalog as catalog } from "../db/schema";
import { AppError, notFound } from "../errors";
import { log } from "./common";

const builtIn = (brandKey: string) => CATALOG.find((b) => [b.brand, ...b.aliases].some((a) => normalize(a) === brandKey));

/** Adds a brand, or a model under a brand, unless the list already has it. */
export function addToCatalog(input: { brand: string; model: string }, userId: number) {
  const typed = { brandKey: normalize(input.brand), modelKey: normalize(input.model) };
  if (!typed.brandKey) throw new AppError(422, "VALIDATION", "اكتب اسم الماركة");
  const known = builtIn(typed.brandKey);
  const brand = known?.brand ?? input.brand;
  const brandKey = normalize(brand);
  if (known && !typed.modelKey) return { brand, model: "" };
  const model = known && Object.entries(known.models).find(([m, aliases]) => [m, ...aliases].some((a) => normalize(a) === typed.modelKey))?.[0];
  if (model) return { brand, model };
  const db = getDb();
  let added = known ? 0 : db.insert(catalog).values({ brand, brandKey }).onConflictDoNothing().run().changes;
  if (typed.modelKey) added += db.insert(catalog).values({ brand, brandKey, model: input.model, modelKey: typed.modelKey }).onConflictDoNothing().run().changes;
  const saved = db.select().from(catalog).where(and(eq(catalog.brandKey, brandKey), eq(catalog.modelKey, typed.modelKey))).get()!;
  if (added) log(userId, "create", "catalog", saved.id, `إضافة إلى قائمة السيارات: ${[saved.brand, saved.model].filter(Boolean).join(" ")}`);
  return { brand: saved.brand, model: saved.model };
}

export function customCatalog() {
  return getDb().select().from(catalog).orderBy(catalog.brand, catalog.model).all();
}

/** Removes the suggestion only. Cars already saved keep their brand and model. */
export function removeFromCatalog(id: number, userId: number) {
  const db = getDb();
  const row = db.select().from(catalog).where(eq(catalog.id, id)).get();
  if (!row) throw notFound("الاسم");
  db.delete(catalog).where(row.modelKey ? eq(catalog.id, id) : eq(catalog.brandKey, row.brandKey)).run();
  log(userId, "delete", "catalog", id, `إزالة من قائمة السيارات: ${[row.brand, row.model].filter(Boolean).join(" ")}`);
}

/** Names this workshop already uses, so the spelling check never argues with them. */
export function vocabulary() {
  const db = getDb();
  return {
    catalog: customCatalog().map(({ brand, model }) => ({ brand, model })),
    parts: db.select({ n: spareParts.name }).from(spareParts).where(isNull(spareParts.deletedAt)).all().map((r) => r.n),
    suppliers: db.select({ n: suppliers.name }).from(suppliers).where(isNull(suppliers.deletedAt)).all().map((r) => r.n),
  };
}
export type Vocabulary = ReturnType<typeof vocabulary>;
