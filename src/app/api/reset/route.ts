import { resetSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { resetAll } from "@/server/services/reset";

export const POST = route(async ({ req, user }) => resetAll((await body(req, resetSchema)).deleteBackups, user.id), "settings.manage");
