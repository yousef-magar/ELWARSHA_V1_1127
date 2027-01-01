import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { can, type Permission } from "@/lib/domain";
import { needsSetup, SESSION_COOKIE, userFromToken } from "./auth";

export const currentUser = cache(async () => userFromToken((await cookies()).get(SESSION_COOKIE)?.value));

/** For pages. Every page calls this itself: layouts do not re-run on client navigation. */
export async function requireUser(permission?: Permission) {
  const user = await currentUser();
  if (!user) redirect(needsSetup() ? "/setup" : "/login");
  if (permission && !can(user.role, permission)) notFound();
  return user;
}
