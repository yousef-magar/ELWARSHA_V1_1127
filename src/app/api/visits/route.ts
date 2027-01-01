import { visitSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { openVisits, saveVisit } from "@/server/services/visits";

/** Visits still open for work. */
export const GET = route(() => openVisits());
export const POST = route(async ({ req, user }) => saveVisit(null, await body(req, visitSchema), user.id));
