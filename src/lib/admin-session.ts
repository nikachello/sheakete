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

// Owner: "<expiresAt>.<signature>". Staff: "<expiresAt>.<staffId>.<signature>".
// The role is never in the token: it is read from the database on each request,
// so a role change or a switched-off account takes effect at once.
export function createAdminSessionToken(now = Date.now(), staffId?: string): string {
  const key = sessionKey();
  if (!key) throw new Error("ADMIN_PASSWORD is not configured");
  if (staffId !== undefined && !/^[\w-]+$/.test(staffId)) throw new Error("Invalid staff id");
  const payload = [String(now + ADMIN_SESSION_MAX_AGE * 1000), ...(staffId ? [staffId] : [])].join(".");
  return `${payload}.${sign(key, payload)}`;
}

/** Whose session this is: `{ staffId: null }` for the owner, or null when the token is not valid. */
export function readAdminSessionToken(token: string | undefined, now = Date.now()): { staffId: string | null } | null {
  const key = sessionKey();
  if (!key || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 2 && parts.length !== 3) return null;
  const signature = parts[parts.length - 1];
  const [expiresAt, staffId] = parts;
  if (!signature || !/^\d+$/.test(expiresAt)) return null;
  if (parts.length === 3 && !/^[\w-]+$/.test(staffId)) return null;
  if (Number(expiresAt) <= now) return null;
  if (!safeEqual(signature, sign(key, parts.slice(0, -1).join(".")))) return null;
  return { staffId: parts.length === 3 ? staffId : null };
}

export function verifyAdminSessionToken(token: string | undefined, now = Date.now()): boolean {
  return readAdminSessionToken(token, now) !== null;
}
