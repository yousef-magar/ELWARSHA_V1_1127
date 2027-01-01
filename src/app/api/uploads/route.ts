import { AppError } from "@/server/errors";
import { route } from "@/server/http/route";
import { MAX_UPLOAD, saveUpload } from "@/server/services/uploads";

/** Stores a photo only. No invoice exists until the review is confirmed. */
export const POST = route(async ({ req, user }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD + 100_000) throw new AppError(413, "TOO_LARGE", "حجم الصورة أكبر من 15 ميجابايت");
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) throw new AppError(400, "NO_FILE", "اختر صورة الفاتورة");
  const { id } = await saveUpload(Buffer.from(await file.arrayBuffer()), user.id);
  return { id };
});
