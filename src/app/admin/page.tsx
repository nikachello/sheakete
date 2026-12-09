import { redirect } from "next/navigation";

// /admin opens the daily work screen.
export default function AdminIndex() {
  redirect("/admin/today");
}
