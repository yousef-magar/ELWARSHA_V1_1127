import { customerSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { deleteCustomer, updateCustomer } from "@/server/services/customers";

export const PUT = route(async ({ req, id, user }) => updateCustomer(id, await body(req, customerSchema), user.id));
export const DELETE = route(({ id, user }) => deleteCustomer(id, user.id), "records.delete");
