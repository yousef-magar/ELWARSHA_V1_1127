import { catalogSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { addToCatalog } from "@/server/services/catalog";

export const POST = route(async ({ req, user }) => addToCatalog(await body(req, catalogSchema), user.id));
