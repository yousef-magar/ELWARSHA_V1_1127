import { route } from "@/server/http/route";
import { createBackup } from "@/server/services/backup";

export const POST = route(async ({ user }) => ({ name: await createBackup(user.id) }), "settings.manage");
