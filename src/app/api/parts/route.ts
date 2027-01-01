import { partCreateSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { createPart, searchParts } from "@/server/services/parts";

export const GET = route(({ req }) => searchParts(new URL(req.url).searchParams.get("q") ?? ""));
export const POST = route(async ({ req, user }) => createPart(await body(req, partCreateSchema), user.id));
