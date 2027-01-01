import { customerSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { createCustomer, listCustomers } from "@/server/services/customers";

export const GET = route(({ req }) => listCustomers({ q: new URL(req.url).searchParams.get("q") ?? "" }));
export const POST = route(async ({ req, user }) =>
  createCustomer(await body(req, customerSchema), user.id, new URL(req.url).searchParams.get("allowDuplicate") === "1"));
