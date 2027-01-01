import { visitSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { deleteVisit, saveVisit } from "@/server/services/visits";

export const PUT = route(async ({ req, id, user }) => saveVisit(id, await body(req, visitSchema), user.id));
export const DELETE = route(({ id, user }) => deleteVisit(id, user.id), "records.delete");
