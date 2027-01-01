import "server-only";
import { z } from "zod";
import { FIELD_KEYS, INTENTS, type VoiceDraft } from "@/lib/drafts";
import { parseVoice } from "@/lib/voice-parser";
import { AppError } from "../errors";
import { aiConfigured, extract } from "./claude";

const output = z.object({
  actions: z.array(z.object({
    intent: z.enum(INTENTS),
    fields: z.array(z.object({ key: z.enum(FIELD_KEYS), value: z.string(), uncertain: z.boolean() })),
  })),
});

const SYSTEM = `You turn speech from an Egyptian car workshop into form fields. The text is an automatic transcript of Egyptian Arabic, so expect misheard words. A person reviews every field before anything is saved.

Return one action per record mentioned, in order. Intents and the fields each may use:
- create_customer: name, phone, address, occupation, notes
- create_vehicle: brand, model, year, color, plate, vin, mileage, notes
- add_part (a spare part bought or fitted): name, partBrand (maker of the part), partNumber, category, compatibleVehicle (e.g. "ميتسوبيشي لانسر 2017"), price (unit price), quantity, supplier (store name without "محل"), notes
- add_labor (مصنعية): amount, description
- update_mileage (عداد): mileage
- visit_notes: complaint, diagnosis, repair, notes
- show_last_visit: query (plate, phone, customer or car to look up)
- compare_price: query (part name)

Write numbers as plain Latin digits: "120 ألف" is 120000, "تسعمية" is 900. Keep names as spoken, in Arabic. Include only fields that were said; the one exception is a car brand that follows from the model (لانسر is ميتسوبيشي), which you mark uncertain. Mark uncertain anything that sounds misheard or incomplete, such as a mobile number that is not 11 digits. Return no actions when the text holds no workshop command.`;

/** Claude when configured; the offline parser otherwise, or if the call fails. Never saves anything. */
export async function understandSpeech(transcript: string): Promise<VoiceDraft> {
  let notice: string | undefined;
  if (aiConfigured()) {
    try {
      const r = await extract(output, SYSTEM, [{ type: "text", text: transcript }]);
      return {
        transcript, engine: "claude",
        actions: r.actions.map((a) => ({ intent: a.intent, fields: Object.fromEntries(a.fields.filter((f) => f.value.trim()).map((f) => [f.key, { value: f.value.trim(), uncertain: f.uncertain }])) })),
      };
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      notice = `${e.message} استُخدم المحلل المحلي بدلًا منها.`;
    }
  }
  return { transcript, engine: "local", actions: parseVoice(transcript), notice };
}
