import { route } from "@/server/http/route";
import { voidPurchase } from "@/server/services/parts";

export const DELETE = route(({ id, user }) => voidPurchase(id, user.id), "records.delete");
