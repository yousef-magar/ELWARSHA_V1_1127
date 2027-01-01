import { installationUpdateSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { updateInstallation } from "@/server/services/installations";

export const PUT = route(async ({ req, id, user }) => updateInstallation(id, await body(req, installationUpdateSchema), user.id));
