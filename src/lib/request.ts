import "server-only";
import { createHash } from "node:crypto";
import { config } from "./config";
import { db } from "./db";

/** Hashed client IP for rate limiting. Raw IPs are never stored. */
export function ipHash(headers: Headers): string | null {
  const ip = headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!ip) return null;
  return createHash("sha256").update(`${config.sessionSecret}:${ip}`).digest("hex").slice(0, 32);
}

/** Verify a Cloudflare Turnstile token. Passes when Turnstile isn't configured. */
export async function verifyTurnstile(token: string | null | undefined, headers: Headers): Promise<boolean> {
  if (!config.turnstileSecret) return true;
  if (!token) return false;
  const body = new URLSearchParams({ secret: config.turnstileSecret, response: token });
  const ip = headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) body.set("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  return Boolean((await res.json().catch(() => null))?.success);
}

/**
 * Fixed-window rate limit stored in Postgres, so it holds across serverless
 * instances. Returns false once `limit` hits land in the current window.
 */
export async function rateLimit(key: string, limit: number, windowSeconds = 60): Promise<boolean> {
  const [row] = await db()<{ count: number }[]>`
    insert into rate_limits (key, window_start)
    values (${key}, to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}))
    on conflict (key, window_start) do update set count = rate_limits.count + 1
    returning count`;
  return row.count <= limit;
}

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
