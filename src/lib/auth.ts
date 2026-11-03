import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { config } from "./config";
import { db } from "./db";
import { normalizeEmail } from "./text";

export { normalizeEmail };

// Two kinds of sessions, both signed cookies:
// - admin: one shared password (as in the fundraiser app)
// - family: a parent signs in with an emailed one-time link

const ADMIN_COOKIE = "admin_session";
const FAMILY_COOKIE = "family_session";
const ADMIN_TTL = 60 * 60 * 24 * 14;
const FAMILY_TTL = 60 * 60 * 24 * 60;
const LINK_TTL_MINUTES = 30;

function sign(value: string) {
  return createHmac("sha256", config.sessionSecret).update(value).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

async function setCookie(name: string, value: string, maxAge: number) {
  (await cookies()).set(name, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  });
}

// --- admin -------------------------------------------------------------------

export function checkPassword(input: string): boolean {
  if (!config.adminPassword || !config.sessionSecret) return false;
  return safeEqual(sign(input), sign(config.adminPassword));
}

export async function startAdminSession() {
  const exp = String(Math.floor(Date.now() / 1000) + ADMIN_TTL);
  await setCookie(ADMIN_COOKIE, `${exp}.${sign(`admin:${exp}`)}`, ADMIN_TTL);
}

export async function endAdminSession() {
  (await cookies()).delete(ADMIN_COOKIE);
}

export async function isAdmin(): Promise<boolean> {
  if (!config.sessionSecret) return false;
  const raw = (await cookies()).get(ADMIN_COOKIE)?.value;
  const [exp, sig] = raw?.split(".") ?? [];
  if (!exp || !sig || !safeEqual(sig, sign(`admin:${exp}`))) return false;
  return Number(exp) > Date.now() / 1000;
}

export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}

// --- family ------------------------------------------------------------------

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Create a one-time sign-in token for an email. Returns the raw token (only ever emailed). */
export async function createLoginToken(email: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db()`
    insert into login_tokens (token_hash, email, expires_at)
    values (${hashToken(token)}, ${normalizeEmail(email)}, now() + make_interval(mins => ${LINK_TTL_MINUTES}))`;
  return token;
}

/**
 * Use a sign-in token: valid once, within 30 minutes. Returns the family id,
 * creating a new family for an email that isn't on the roster yet.
 */
export async function redeemLoginToken(token: string): Promise<string | null> {
  return (await db().begin(async (sql) => {
    const [t] = await sql<{ email: string }[]>`
      update login_tokens set used_at = now()
      where token_hash = ${hashToken(token)} and used_at is null and expires_at > now()
      returning email`;
    if (!t) return null;
    const [existing] = await sql<{ family_id: string }[]>`select family_id from family_contacts where email = ${t.email}`;
    if (existing) return existing.family_id;
    const [f] = await sql<{ id: string }[]>`insert into families default values returning id`;
    await sql`insert into family_contacts (family_id, email) values (${f.id}, ${t.email})`;
    return f.id;
  })) as string | null;
}

export async function startFamilySession(familyId: string) {
  const exp = String(Math.floor(Date.now() / 1000) + FAMILY_TTL);
  await setCookie(FAMILY_COOKIE, `${familyId}.${exp}.${sign(`family:${familyId}:${exp}`)}`, FAMILY_TTL);
}

export async function endFamilySession() {
  (await cookies()).delete(FAMILY_COOKIE);
}

/** The signed-in family's id, or null. */
export async function currentFamilyId(): Promise<string | null> {
  if (!config.sessionSecret) return null;
  const raw = (await cookies()).get(FAMILY_COOKIE)?.value;
  const [familyId, exp, sig] = raw?.split(".") ?? [];
  if (!familyId || !exp || !sig || !safeEqual(sig, sign(`family:${familyId}:${exp}`))) return null;
  if (Number(exp) <= Date.now() / 1000) return null;
  return familyId;
}

export async function requireFamily(): Promise<string> {
  const id = await currentFamilyId();
  if (!id) redirect("/signin");
  return id;
}
