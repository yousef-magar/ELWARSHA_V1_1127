import { cookies } from "next/headers";
import { logout, SESSION_COOKIE } from "@/server/auth/auth";
import { publicRoute } from "@/server/http/route";

export const POST = publicRoute(async () => {
  const jar = await cookies();
  logout(jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
});
