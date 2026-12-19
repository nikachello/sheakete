import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/admin-auth";
import { homePath } from "@/lib/staff";

// /admin opens the person's first screen: the daily work screen for the owner.
export default async function AdminIndex() {
  const viewer = await currentStaff();
  redirect(viewer ? homePath(viewer.role) : "/admin/shesvla");
}
