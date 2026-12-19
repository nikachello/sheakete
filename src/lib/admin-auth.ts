import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, readAdminSessionToken } from "@/lib/admin-session";
import { OWNER_NAME, canAccess, homePath, type Role, type Section } from "@/lib/staff";
import { prisma } from "@/lib/prisma";

/** The signed-in person. `id` is null for the owner. */
export type Viewer = { id: string | null; name: string; role: Role };

/**
 * Who is signed in, or null. Staff are looked up on every request, so a changed
 * role or a switched-off account applies at once, not when the session runs out.
 */
export const currentStaff = cache(async (): Promise<Viewer | null> => {
  const session = readAdminSessionToken((await cookies()).get(ADMIN_COOKIE)?.value);
  if (!session) return null;
  if (session.staffId === null) return { id: null, name: OWNER_NAME, role: "OWNER" };
  const staff = await prisma.staff.findUnique({
    where: { id: session.staffId },
    select: { id: true, name: true, role: true, active: true },
  });
  return staff?.active ? { id: staff.id, name: staff.name, role: staff.role } : null;
});

export async function isAdmin(): Promise<boolean> {
  return (await currentStaff()) !== null;
}

/** Anyone signed in. Used by read-only helpers that several screens share. */
export async function requireAdmin(): Promise<Viewer> {
  const viewer = await currentStaff();
  if (!viewer) throw new Error("Unauthorized");
  return viewer;
}

/** For actions that change something: the person must have this section. */
export async function requireAccess(section: Section): Promise<Viewer> {
  const viewer = await requireAdmin();
  if (!canAccess(viewer.role, section)) throw new Error("ამ მოქმედების უფლება არ გაქვთ");
  return viewer;
}

/** For pages: sends the person to sign in, or to their own first screen. */
export async function pageAccess(section: Section): Promise<Viewer> {
  const viewer = await currentStaff();
  if (!viewer) redirect("/admin/shesvla");
  if (!canAccess(viewer.role, section)) redirect(homePath(viewer.role));
  return viewer;
}
