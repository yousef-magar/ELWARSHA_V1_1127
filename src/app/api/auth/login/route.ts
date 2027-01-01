import { loginSchema } from "@/lib/schemas";
import { login } from "@/server/auth/auth";
import { body, publicRoute, startSession } from "@/server/http/route";

export const POST = publicRoute(async (req) => {
  const { username, password } = await body(req, loginSchema);
  await startSession(req, await login(username, password));
});
