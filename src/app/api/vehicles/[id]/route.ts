import { vehicleSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { deleteVehicle, updateVehicle } from "@/server/services/vehicles";

export const PUT = route(async ({ req, id, user }) => updateVehicle(id, await body(req, vehicleSchema), user.id));
export const DELETE = route(({ id, user }) => deleteVehicle(id, user.id), "records.delete");
