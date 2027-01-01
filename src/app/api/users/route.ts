import { userCreateSchema } from "@/lib/schemas";
import { createUser } from "@/server/auth/auth";
import { body, route } from "@/server/http/route";

export const POST = route(async ({ req, user }) => createUser(await body(req, userCreateSchema), user.id), "settings.manage");
