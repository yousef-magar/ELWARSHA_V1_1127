import { restoreSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { restore } from "@/server/services/admin";

export const POST = route(async ({ req, user }) => {
  const { entity, id } = await body(req, restoreSchema);
  restore(entity, id, user.id);
}, "settings.manage");
