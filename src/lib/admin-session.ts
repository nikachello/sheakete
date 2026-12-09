import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Kept free of `next/headers` so it can be used from the proxy (middleware) too.
export const ADMIN_COOKIE = "admin_session";
export const LEGACY_ADMIN_COOKIE = "admin_access";
export const ADMIN_SESSION_MAX_AGE = 7 * 86400; // seconds

// Derived from the password, so changing ADMIN_PASSWORD revokes every session.
function sessionKey(): Buffer | null {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return null;
  return createHash("sha256").update(`admin-session:${password}`).digest();
}

function sign(key: Buffer, payload: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function checkAdminPassword(input: string): boolean {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return false;
  // Hash both sides so the comparison is constant-time regardless of length.
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(password).digest();
  return timingSafeEqual(a, b);
}

export function createAdminSessionToken(now = Date.now()): string {
  const key = sessionKey();
  if (!key) throw new Error("ADMIN_PASSWORD is not configured");
  const expiresAt = String(now + ADMIN_SESSION_MAX_AGE * 1000);
  return `${expiresAt}.${sign(key, expiresAt)}`;
}

export function verifyAdminSessionToken(token: string | undefined, now = Date.now()): boolean {
  const key = sessionKey();
  if (!key || !token) return false;
  const [expiresAt, signature, extra] = token.split(".");
  if (!expiresAt || !signature || extra !== undefined || !/^\d+$/.test(expiresAt)) return false;
  if (Number(expiresAt) <= now) return false;
  return safeEqual(signature, sign(key, expiresAt));
}
