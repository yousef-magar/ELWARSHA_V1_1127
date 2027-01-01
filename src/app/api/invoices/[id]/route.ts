import { invoiceSchema } from "@/lib/schemas";
import { body, route } from "@/server/http/route";
import { deleteInvoice, saveInvoice } from "@/server/services/invoices";

export const PUT = route(async ({ req, id, user }) => saveInvoice(id, await body(req, invoiceSchema), user.id));
export const DELETE = route(({ id, user }) => deleteInvoice(id, user.id), "records.delete");
