import { route } from "@/server/http/route";
import { lastVisitOf } from "@/server/services/visits";

export const GET = route(({ id }) => ({ visit: lastVisitOf(id) }));
