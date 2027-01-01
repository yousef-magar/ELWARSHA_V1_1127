import { supplierSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { deleteSupplier, saveSupplier } from "@/server/services/suppliers";

export const PUT = route(async ({ req, id, user }) => saveSupplier(id, await body(req, supplierSchema), user.id));
export const DELETE = route(({ id, user }) => deleteSupplier(id, user.id), "records.delete");
