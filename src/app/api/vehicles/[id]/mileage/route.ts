import { mileageSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { updateMileage } from "@/server/services/vehicles";

export const POST = route(async ({ req, id, user }) => {
  const { mileage, confirmMileage } = await body(req, mileageSchema);
  return updateMileage(id, mileage, confirmMileage, user.id);
});
