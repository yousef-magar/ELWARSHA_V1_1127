import { setupSchema } from "@/lib/schemas";
import { setupOwner } from "@/server/auth/auth";
import { body, publicRoute, startSession } from "@/server/http/route";

export const POST = publicRoute(async (req) => startSession(req, await setupOwner(await body(req, setupSchema))));
