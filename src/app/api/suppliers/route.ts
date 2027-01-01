import { supplierSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { saveSupplier, supplierNames } from "@/server/services/suppliers";

export const GET = route(() => supplierNames());
export const POST = route(async ({ req, user }) => saveSupplier(null, await body(req, supplierSchema), user.id));
