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

// Best-effort, per server instance: slows down password guessing.
const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; resetAt: number }>();

function clientKey(forwardedFor: string | null): string {
  return forwardedFor?.split(",")[0]?.trim() || "unknown";
}

export async function loginAdmin(password: unknown) {
  const key = clientKey((await headers()).get("x-forwarded-for"));
  const now = Date.now();
  const entry = failures.get(key);
  if (entry && entry.resetAt > now && entry.count >= MAX_FAILURES) {
    return { success: false as const, error: "ძალიან ბევრი მცდელობა. სცადეთ 15 წუთში." };
  }

  if (typeof password !== "string" || password.length > 200 || !checkAdminPassword(password)) {
    const current = entry && entry.resetAt > now ? entry : { count: 0, resetAt: now + WINDOW_MS };
    current.count++;
    failures.set(key, current);
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { success: false as const, error: "არასწორი პაროლი" };
  }

  failures.delete(key);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE, createAdminSessionToken(now), {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: ADMIN_SESSION_MAX_AGE,
  });
  // Old cookie held the raw password; remove it from the browser.
  cookieStore.delete(LEGACY_ADMIN_COOKIE);
  return { success: true as const };
}

export async function logoutAdmin() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE);
  cookieStore.delete(LEGACY_ADMIN_COOKIE);
  redirect("/admin/shesvla");
}
