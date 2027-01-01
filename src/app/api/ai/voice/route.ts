import { transcriptSchema } from "@/lib/schemas";
import { understandSpeech } from "@/server/ai/voice";
import { body, route } from "@/server/http/route";

/** Returns a draft for the review screen. Writes nothing. */
export const POST = route(async ({ req }) => understandSpeech((await body(req, transcriptSchema)).transcript));
