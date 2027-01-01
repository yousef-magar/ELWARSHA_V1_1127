import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { AppError } from "../errors";

export const aiModel = () => process.env.AI_MODEL || "claude-opus-5-6";
/** AI_ENABLED covers sign-ins the SDK resolves itself (`ant auth login`), which set no variable. */
export const aiConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.AI_ENABLED === "true");

export const AI_OFF = new AppError(503, "AI_NOT_CONFIGURED", "قراءة الفواتير بالذكاء الاصطناعي غير مفعّلة. أضف ANTHROPIC_API_KEY إلى ملف .env.local ثم أعد تشغيل البرنامج.");

/** One request, one validated object back. Returns data only; callers must put it in front of a person. */
export async function extract<T extends z.ZodType>(schema: T, system: string, content: Anthropic.Beta.BetaContentBlockParam[]): Promise<z.infer<T>> {
  if (!aiConfigured()) throw AI_OFF;
  // maxRetries 1: someone is standing at the counter waiting.
  const client = new Anthropic({ timeout: 120_000, maxRetries: 1 });
  try {
    const res = await client.beta.messages.parse({
      model: aiModel(),
      max_tokens: 16_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content }],
      output_config: { format: betaZodOutputFormat(schema), effort: "medium" },
    });
    if (res.stop_reason !== "end_turn" || !res.parsed_output) throw new AppError(502, "AI_NO_RESULT", "تعذّر على الذكاء الاصطناعي قراءة البيانات. حاول مرة أخرى أو اكتبها يدويًا.");
    return res.parsed_output;
  } catch (e) {
    if (e instanceof AppError) throw e;
    console.error("[ai]", e instanceof Error ? `${e.name}: ${e.message}` : e);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AppError(502, "AI_AUTH", "رُفض مفتاح الذكاء الاصطناعي. راجع ANTHROPIC_API_KEY.");
    if (e instanceof Anthropic.RateLimitError) throw new AppError(503, "AI_BUSY", "خدمة الذكاء الاصطناعي مزدحمة. حاول بعد دقيقة.");
    if (e instanceof Anthropic.APIConnectionError) throw new AppError(503, "AI_OFFLINE", "لا يوجد اتصال بخدمة الذكاء الاصطناعي. تحقق من الإنترنت.");
    throw new AppError(502, "AI_FAILED", "حدثت مشكلة أثناء قراءة البيانات. حاول مرة أخرى أو اكتبها يدويًا.");
  }
}
