import { vehicleSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { createVehicle, searchVehicles } from "@/server/services/vehicles";

export const GET = route(({ req }) => searchVehicles(new URL(req.url).searchParams.get("q") ?? ""));
export const POST = route(async ({ req, user }) => createVehicle(await body(req, vehicleSchema), user.id));
