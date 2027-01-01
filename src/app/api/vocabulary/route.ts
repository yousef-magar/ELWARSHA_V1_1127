import { aiConfigured } from "@/server/ai/claude";
import { route } from "@/server/http/route";
import { vocabulary } from "@/server/services/catalog";

export const GET = route(() => ({ ...vocabulary(), ai: aiConfigured() }));
