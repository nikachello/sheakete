import { prisma } from "@/lib/prisma";
import type { Viewer } from "@/lib/admin-auth";

/**
 * One line in the audit log. Never throws: a failed log line must not undo
 * or hide the action it describes.
 */
export async function audit(viewer: Pick<Viewer, "id" | "name">, summary: string): Promise<void> {
  try {
    await prisma.auditLog.create({ data: { actor: viewer.name, staffId: viewer.id, summary: summary.slice(0, 500) } });
  } catch (error) {
    console.error("Failed to write audit log:", error);
  }
}

export async function recentAudit(take = 200) {
  return prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take });
}
