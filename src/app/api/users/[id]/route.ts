import { userUpdateSchema } from "@/lib/schemas";
import { updateUser } from "@/server/auth/auth";
import { body, route } from "@/server/http/route";

export const PUT = route(async ({ req, id, user }) => updateUser(id, await body(req, userUpdateSchema), user.id), "settings.manage");
