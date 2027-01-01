import { partSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { deletePart, partProfile, updatePart } from "@/server/services/parts";

export const GET = route(({ id }) => { const { part, prices } = partProfile(id); return { part, prices }; });
export const PUT = route(async ({ req, id, user }) => updatePart(id, await body(req, partSchema), user.id));
export const DELETE = route(({ id, user }) => deletePart(id, user.id), "records.delete");
