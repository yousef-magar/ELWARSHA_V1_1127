import { z } from "zod";
import { readInvoice } from "@/server/ai/invoice";
import { body, route } from "@/server/http/route";
import { suggestParts } from "@/server/services/invoices";

/** Returns a draft for the review screen. Writes nothing. */
export const POST = route(async ({ req }) => {
  const { uploadId } = await body(req, z.object({ uploadId: z.uuid() }));
  const draft = await readInvoice(uploadId);
  const suggestions = draft.items.map((i) => suggestParts({ name: i.name.value, partBrand: i.partBrand.value, partNumber: i.partNumber.value, compatibleVehicle: i.compatibleVehicle.value }));
  return { draft, suggestions };
});
