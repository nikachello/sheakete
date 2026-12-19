"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  ADMIN_COOKIE,
  ADMIN_SESSION_MAX_AGE,
  LEGACY_ADMIN_COOKIE,
  checkAdminPassword,
  createAdminSessionToken,
} from "@/lib/admin-session";
import { OWNER_NAME, homePath, nameKey, verifyPassword, type Role } from "@/lib/staff";
import { prisma } from "@/lib/prisma";
import { audit } from "@/services/staff/audit.service";

// Best-effort, per server instance: slows down password guessing.
const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; resetAt: number }>();

function clientKey(forwardedFor: string | null): string {
  return forwardedFor?.split(",")[0]?.trim() || "unknown";
}

type Signed = { id: string | null; name: string; role: Role };

/** The owner signs in with no name and ADMIN_PASSWORD; staff with their name and own password. */
async function checkLogin(name: string, password: string): Promise<Signed | null> {
  if (!nameKey(name)) {
    return checkAdminPassword(password) ? { id: null, name: OWNER_NAME, role: "OWNER" } : null;
  }
  const staff = await prisma.staff.findFirst({
    where: { name: { equals: name.trim(), mode: "insensitive" }, active: true },
  });
  if (!staff || !verifyPassword(password, staff.passwordHash)) return null;
  return { id: staff.id, name: staff.name, role: staff.role };
}

export async function loginAdmin(password: unknown, name: unknown = "") {
  const key = clientKey((await headers()).get("x-forwarded-for"));
  const now = Date.now();
  const entry = failures.get(key);
  if (entry && entry.resetAt > now && entry.count >= MAX_FAILURES) {
    return { success: false as const, error: "ძალიან ბევრი მცდელობა. სცადეთ 15 წუთში." };
  }

  const valid = typeof password === "string" && password.length <= 200 && typeof name === "string" && name.length <= 100;
  const signed = valid ? await checkLogin(name, password) : null;
  if (!signed) {
    const current = entry && entry.resetAt > now ? entry : { count: 0, resetAt: now + WINDOW_MS };
    current.count++;
    failures.set(key, current);
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { success: false as const, error: "სახელი ან პაროლი არასწორია" };
  }

  failures.delete(key);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE, createAdminSessionToken(now, signed.id ?? undefined), {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: ADMIN_SESSION_MAX_AGE,
  });
  // Old cookie held the raw password; remove it from the browser.
  cookieStore.delete(LEGACY_ADMIN_COOKIE);
  if (signed.id) {
    await prisma.staff.update({ where: { id: signed.id }, data: { lastLoginAt: new Date(now) } }).catch(() => null);
  }
  await audit(signed, "შევიდა სისტემაში");
  return { success: true as const, home: homePath(signed.role) };
}

export async function logoutAdmin() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE);
  cookieStore.delete(LEGACY_ADMIN_COOKIE);
  redirect("/admin/shesvla");
}
