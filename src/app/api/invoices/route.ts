import { invoiceSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { saveInvoice } from "@/server/services/invoices";

export const POST = route(async ({ req, user }) => saveInvoice(null, await body(req, invoiceSchema), user.id));
