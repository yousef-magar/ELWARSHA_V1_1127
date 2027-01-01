import { settingsSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { saveSettings } from "@/server/services/common";

export const PUT = route(async ({ req, user }) => saveSettings(await body(req, settingsSchema), user.id), "settings.manage");
