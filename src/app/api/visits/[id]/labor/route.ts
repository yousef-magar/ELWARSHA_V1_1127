import { visitSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { addLabor } from "@/server/services/visits";

export const POST = route(async ({ req, id, user }) => addLabor(id, await body(req, visitSchema.shape.labor.element), user.id));
