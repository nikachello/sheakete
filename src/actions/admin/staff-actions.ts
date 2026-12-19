"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccess } from "@/lib/admin-auth";
import { MIN_PASSWORD_LENGTH, ROLE_LABELS, STAFF_ROLES, hashPassword } from "@/lib/staff";
import { prisma } from "@/lib/prisma";
import { audit } from "@/services/staff/audit.service";

type Result = { success: true } | { success: false; error: string };

const name = z.string().trim().min(2, "სახელი ძალიან მოკლეა").max(40, "სახელი ძალიან გრძელია");
const password = z.string().min(MIN_PASSWORD_LENGTH, `პაროლი მინიმუმ ${MIN_PASSWORD_LENGTH} სიმბოლო უნდა იყოს`).max(200);
const role = z.enum(STAFF_ROLES as [string, ...string[]]).transform((r) => r as (typeof STAFF_ROLES)[number]);
const id = z.string().uuid();

function fail(error: unknown, fallback: string): Result {
  if (error instanceof z.ZodError) return { success: false, error: error.issues[0]?.message || "არასწორი მონაცემები" };
  console.error(fallback, error);
  // Refused access carries its own message.
  return { success: false, error: error instanceof Error && error.message.includes("უფლება") ? error.message : fallback };
}

async function nameTaken(value: string, exceptId?: string): Promise<boolean> {
  const other = await prisma.staff.findFirst({
    where: { name: { equals: value, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  return other !== null;
}

/** Only the owner manages accounts. The owner types the first password and passes it on. */
export async function createStaff(raw: unknown): Promise<Result> {
  try {
    const viewer = await requireAccess("staff");
    const input = z.object({ name, password, role }).parse(raw);
    if (await nameTaken(input.name)) return { success: false, error: "ასეთი სახელით თანამშრომელი უკვე არსებობს" };
    await prisma.staff.create({ data: { name: input.name, role: input.role, passwordHash: hashPassword(input.password) } });
    await audit(viewer, `დაამატა თანამშრომელი ${input.name} (${ROLE_LABELS[input.role]})`);
    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error) {
    return fail(error, "თანამშრომელი ვერ დაემატა");
  }
}

export async function updateStaff(raw: unknown): Promise<Result> {
  try {
    const viewer = await requireAccess("staff");
    const input = z.object({ id, role, active: z.boolean() }).parse(raw);
    const before = await prisma.staff.findUnique({ where: { id: input.id } });
    if (!before) return { success: false, error: "თანამშრომელი ვერ მოიძებნა" };
    await prisma.staff.update({ where: { id: input.id }, data: { role: input.role, active: input.active } });
    const changes = [
      before.role !== input.role ? `როლი: ${ROLE_LABELS[before.role]} → ${ROLE_LABELS[input.role]}` : null,
      before.active !== input.active ? (input.active ? "ჩართო წვდომა" : "გათიშა წვდომა") : null,
    ].filter(Boolean);
    if (changes.length) await audit(viewer, `${before.name}: ${changes.join(", ")}`);
    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error) {
    return fail(error, "ცვლილება ვერ შეინახა");
  }
}

export async function resetStaffPassword(raw: unknown): Promise<Result> {
  try {
    const viewer = await requireAccess("staff");
    const input = z.object({ id, password }).parse(raw);
    const staff = await prisma.staff.update({ where: { id: input.id }, data: { passwordHash: hashPassword(input.password) } });
    await audit(viewer, `შეცვალა პაროლი: ${staff.name}`);
    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error) {
    return fail(error, "პაროლი ვერ შეიცვალა");
  }
}
