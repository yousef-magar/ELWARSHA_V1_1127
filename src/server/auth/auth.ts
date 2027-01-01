import "server-only";
import { and, count, eq, gt, lt, ne } from "drizzle-orm";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { ROLE_LABEL, type Role } from "@/lib/domain";
import { getDb, tx } from "../db/client";
import { sessions, users } from "../db/schema";
import { AppError, notFound } from "../errors";
import { changed } from "../services/changes";
import { log, saveSettings } from "../services/common";

const derive = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
export const SESSION_COOKIE = "elwarsha_session";
export const SESSION_DAYS = 14;

export interface SessionUser { id: number; name: string; username: string; role: Role }

async function hash(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt, 64)).toString("hex")}`;
}
async function verify(password: string, stored: string) {
  const [salt, key] = stored.split(":").map((h) => Buffer.from(h, "hex"));
  return timingSafeEqual(await derive(password, salt, 64), key);
}
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export const needsSetup = () => getDb().select({ n: count() }).from(users).get()!.n === 0;

function openSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const db = getDb();
  db.delete(sessions).where(lt(sessions.expiresAt, new Date().toISOString())).run();
  // Only the digest is stored: a leaked database does not leak live sessions.
  db.insert(sessions).values({ tokenHash: digest(token), userId, expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString() }).run();
  return token;
}

export async function setupOwner(input: { workshopName: string; name: string; username: string; password: string }) {
  const passwordHash = await hash(input.password);
  return tx(() => {
    if (!needsSetup()) throw new AppError(409, "ALREADY_SETUP", "البرنامج مُعَدّ بالفعل. سجّل دخولك.");
    const u = getDb().insert(users).values({ name: input.name, username: input.username, passwordHash, role: "owner" }).returning().get();
    saveSettings({ workshopName: input.workshopName });
    return openSession(u.id);
  });
}

const attempts = new Map<string, { n: number; until: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW = 10 * 60_000;
const DUMMY = `${"00".repeat(16)}:${"00".repeat(64)}`;

export async function login(username: string, password: string) {
  const now = Date.now();
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  const a = attempts.get(username);
  if (a && a.until > now && a.n >= MAX_ATTEMPTS) throw new AppError(429, "LOCKED", "محاولات كثيرة. انتظر 10 دقائق ثم حاول مرة أخرى.");
  attempts.set(username, { n: a && a.until > now ? a.n + 1 : 1, until: now + WINDOW });
  const u = getDb().select().from(users).where(eq(users.username, username)).get();
  const ok = await verify(password, u?.passwordHash ?? DUMMY);
  if (!u || !ok || !u.active) throw new AppError(401, "BAD_LOGIN", "اسم المستخدم أو كلمة المرور غير صحيحة");
  attempts.delete(username);
  return openSession(u.id);
}

export function userFromToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  return getDb().select({ id: users.id, name: users.name, username: users.username, role: users.role })
    .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, digest(token)), gt(sessions.expiresAt, new Date().toISOString()), eq(users.active, true))).get() ?? null;
}
export function logout(token: string | undefined) {
  if (token) getDb().delete(sessions).where(eq(sessions.tokenHash, digest(token))).run();
}

export const listUsers = () => getDb().select({ id: users.id, name: users.name, username: users.username, role: users.role, active: users.active }).from(users).orderBy(users.id).all();

const USER_FIELDS = { name: "الاسم", username: "اسم المستخدم", role: ["الصلاحية", (r: Role) => ROLE_LABEL[r]] as [string, (r: Role) => string], active: ["الحساب", (a: boolean) => (a ? "نشط" : "موقوف")] as [string, (a: boolean) => string] };
export async function createUser(input: { name: string; username: string; password: string; role: Role }, by: number) {
  const passwordHash = await hash(input.password);
  return tx(() => {
    if (getDb().select().from(users).where(eq(users.username, input.username)).get()) throw new AppError(409, "DUPLICATE", "اسم المستخدم مستخدَم بالفعل");
    const u = getDb().insert(users).values({ name: input.name, username: input.username, role: input.role, passwordHash }).returning().get();
    log(by, "create", "user", u.id, `مستخدم جديد: ${u.name}`, changed(USER_FIELDS, null, u));
    return { id: u.id };
  });
}

export async function updateUser(id: number, input: { name: string; role: Role; active: boolean; password?: string }, by: number) {
  const passwordHash = input.password ? await hash(input.password) : undefined;
  return tx(() => {
    const db = getDb();
    const old = db.select().from(users).where(eq(users.id, id)).get();
    if (!old) throw notFound("المستخدم");
    if (input.role !== "owner" || !input.active) {
      const others = db.select({ n: count() }).from(users).where(and(eq(users.role, "owner"), eq(users.active, true), ne(users.id, id))).get()!.n;
      if (!others) throw new AppError(409, "LAST_OWNER", "يجب أن يبقى صاحب ورشة واحد نشط على الأقل");
    }
    db.update(users).set({ name: input.name, role: input.role, active: input.active, ...(passwordHash && { passwordHash }) }).where(eq(users.id, id)).run();
    if ((passwordHash || !input.active) && id !== by) db.delete(sessions).where(eq(sessions.userId, id)).run();
    log(by, "update", "user", id, `تعديل مستخدم: ${input.name}`, [...changed(USER_FIELDS, old, { ...old, ...input }), ...(passwordHash ? [{ label: "كلمة المرور", from: null, to: "تغيّرت" }] : [])]);
    return { id };
  });
}
