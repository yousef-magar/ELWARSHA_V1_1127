import { route } from "@/server/http/route";
import { discardUpload, readUpload } from "@/server/services/uploads";

export const GET = route(async ({ params }) => {
  const { bytes, mime } = await readUpload(params.id);
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=3600", "Content-Security-Policy": "default-src 'none'" } });
});
export const DELETE = route(({ params }) => discardUpload(params.id));
