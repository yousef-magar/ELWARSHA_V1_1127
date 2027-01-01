import "server-only";
import { and, eq, lt, notInArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { dataDir, getDb } from "../db/client";
import { purchaseInvoices, uploads } from "../db/schema";
import { AppError, notFound } from "../errors";

export const MAX_UPLOAD = 15 * 1024 * 1024;
const TYPES: Record<string, { mime: string; ext: string }> = {
  jpeg: { mime: "image/jpeg", ext: "jpg" }, png: { mime: "image/png", ext: "png" }, webp: { mime: "image/webp", ext: "webp" },
};
const filePath = (name: string) => path.join(dataDir(), "uploads", path.basename(name));

/** Stores the original bytes outside the web root. Type is decided by content, never by the claimed name. */
export async function saveUpload(bytes: Buffer, userId: number) {
  if (bytes.length > MAX_UPLOAD) throw new AppError(413, "TOO_LARGE", "حجم الصورة أكبر من 15 ميجابايت");
  let type;
  try {
    const img = sharp(bytes, { limitInputPixels: 80_000_000 });
    type = TYPES[(await img.metadata()).format ?? ""];
    if (type) await img.stats(); // forces a full decode, so a truncated photo is caught now
  } catch {
    throw new AppError(422, "BAD_IMAGE", "ملف الصورة تالف أو غير مدعوم");
  }
  if (!type) throw new AppError(422, "BAD_IMAGE", "الأنواع المدعومة: JPG وPNG وWebP");
  await removeStale();
  const id = randomUUID();
  const fileName = `${id}.${type.ext}`;
  await writeFile(filePath(fileName), bytes, { flag: "wx" });
  return getDb().insert(uploads).values({ id, fileName, mime: type.mime, size: bytes.length, createdBy: userId }).returning().get();
}

export function getUpload(id: string) {
  const u = getDb().select().from(uploads).where(eq(uploads.id, id)).get();
  if (!u) throw notFound("الصورة");
  return u;
}
export async function readUpload(id: string) {
  const u = getUpload(id);
  return { mime: u.mime, bytes: await readFile(filePath(u.fileName)) };
}

/** Upright and sized for the vision model; the stored original is untouched. */
export async function imageForAi(id: string) {
  const { bytes } = await readUpload(id);
  return sharp(bytes).rotate().resize(2200, 2200, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
}

async function remove(u: { id: string; fileName: string }) {
  getDb().delete(uploads).where(eq(uploads.id, u.id)).run();
  await unlink(filePath(u.fileName)).catch(() => {});
}

/** Cancelling a review discards its photo, unless it already belongs to an invoice (deleted ones included). */
export async function discardUpload(id: string) {
  const u = getUpload(id);
  if (getDb().select({ id: purchaseInvoices.id }).from(purchaseInvoices).where(eq(purchaseInvoices.uploadId, id)).get())
    throw new AppError(409, "IN_USE", "الصورة مرتبطة بفاتورة محفوظة");
  await remove(u);
}

/** Photos from reviews abandoned over a week ago. */
async function removeStale() {
  const used = getDb().select({ id: purchaseInvoices.uploadId }).from(purchaseInvoices).where(sql`${purchaseInvoices.uploadId} is not null`);
  const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
  for (const u of getDb().select().from(uploads).where(and(lt(uploads.createdAt, cutoff), notInArray(uploads.id, used))).all()) await remove(u);
}
