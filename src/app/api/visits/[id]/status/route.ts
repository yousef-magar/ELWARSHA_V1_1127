import { visitStatusSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { setVisitStatus } from "@/server/services/visits";

export const POST = route(async ({ req, id, user }) => setVisitStatus(id, (await body(req, visitStatusSchema)).status, user.id));
