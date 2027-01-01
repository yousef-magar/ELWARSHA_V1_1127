import { purchaseSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { addPurchase } from "@/server/services/parts";

export const POST = route(async ({ req, id, user }) => addPurchase(id, await body(req, purchaseSchema), user.id));
