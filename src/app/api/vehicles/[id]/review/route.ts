import { route } from "@/server/http/route";
import { vehicleReview } from "@/server/services/visits";

export const GET = route(({ id }) => vehicleReview(id));
