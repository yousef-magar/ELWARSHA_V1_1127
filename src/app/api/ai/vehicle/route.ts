import { readVehicle } from "@/server/ai/vehicle";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/route";
import { MAX_UPLOAD } from "@/server/services/uploads";
import { findByIdentity } from "@/server/services/vehicles";

const MAX_PHOTOS = 4;
/** Returns a draft to confirm, and the car it belongs to if already on file. Writes nothing. */
export const POST = route(async ({ req }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_PHOTOS * MAX_UPLOAD + 100_000) throw new AppError(413, "TOO_LARGE", "حجم الصور أكبر من المسموح به");
  const files = ((await req.formData().catch(() => null))?.getAll("photos") ?? []).filter((f): f is File => f instanceof File);
  if (!files.length) throw new AppError(400, "NO_FILE", "اختر صورة للسيارة");
  if (files.length > MAX_PHOTOS) throw new AppError(422, "TOO_MANY", `الحد الأقصى ${MAX_PHOTOS} صور`);
  if (files.some((f) => f.size > MAX_UPLOAD)) throw new AppError(413, "TOO_LARGE", "حجم الصورة أكبر من 15 ميجابايت");
  const draft = await readVehicle(await Promise.all(files.map(async (f) => Buffer.from(await f.arrayBuffer()))));
  return { draft, match: findByIdentity(draft.fields.plate?.value ?? "", draft.fields.vin?.value ?? "") ?? null };
});
