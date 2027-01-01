import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z, ZodError, type ZodType } from "zod";
import { can, type Permission } from "@/lib/domain";
import { SESSION_COOKIE, SESSION_DAYS, userFromToken, type SessionUser } from "../auth/auth";
import { AppError } from "../errors";

interface Ctx { req: Request; user: SessionUser; params: Record<string, string>; id: number }
type Handler = (c: Ctx) => unknown;

/** Cookies ride along on cross-site requests in some browsers; a write must come from this origin. */
function checkOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const foreign = origin !== null && (!URL.canParse(origin) || new URL(origin).host !== host);
  if (foreign || site === "cross-site") throw new AppError(403, "BAD_ORIGIN", "الطلب مرفوض");
}

export function failure(e: unknown) {
  if (e instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const i of e.issues) fields[i.path.join(".")] ??= i.message;
    return NextResponse.json({ error: { code: "VALIDATION", message: e.issues[0]?.message ?? "راجع البيانات", fields } }, { status: 422 });
  }
  if (e instanceof AppError) return NextResponse.json({ error: { code: e.code, message: e.message, ...e.extra } }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: { code: "INTERNAL", message: "حدث خطأ غير متوقع. حاول مرة أخرى." } }, { status: 500 });
}

const respond = (r: unknown) => (r instanceof Response ? r : NextResponse.json(r ?? { ok: true }));

export function route(handler: Handler, permission?: Permission) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      if (req.method !== "GET") checkOrigin(req);
      const user = userFromToken((await cookies()).get(SESSION_COOKIE)?.value);
      if (!user) throw new AppError(401, "UNAUTHENTICATED", "سجّل دخولك أولًا");
      if (permission && !can(user.role, permission)) throw new AppError(403, "FORBIDDEN", "ليست لديك صلاحية لهذه العملية");
      const p = (await ctx.params) ?? {}; // undefined on routes without a dynamic segment
      const id = Number(p.id);
      return respond(await handler({ req, user, params: p, id: Number.isInteger(id) ? id : -1 }));
    } catch (e) {
      return failure(e);
    }
  };
}

/** Setup and login only. */
export function publicRoute(handler: (req: Request) => unknown) {
  return async (req: Request) => {
    try {
      checkOrigin(req);
      return respond(await handler(req));
    } catch (e) {
      return failure(e);
    }
  };
}

export async function body<T extends ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  const json = await req.json().catch(() => { throw new AppError(400, "BAD_JSON", "بيانات الطلب غير صحيحة"); });
  return schema.parse(json);
}

export async function startSession(req: Request, token: string) {
  const https = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol).startsWith("https");
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: https, path: "/", maxAge: SESSION_DAYS * 86_400 });
}
