import { installationSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { createInstallation } from "@/server/services/installations";

export const POST = route(async ({ req, user }) => createInstallation(await body(req, installationSchema), user.id));
