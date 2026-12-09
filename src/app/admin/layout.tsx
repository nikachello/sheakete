import React from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { getSettings } from "@/services/settings/settings.service";
import { DEFAULT_SETTINGS } from "@/lib/settings";

// Reads settings from the database: never prerender at build time.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Only the (non-secret) shop name is read here, so this is safe on the login page too.
  // A database hiccup must not take the whole admin down.
  const { shopName } = await getSettings().catch(() => DEFAULT_SETTINGS);
  return <AdminShell shopName={shopName}>{children}</AdminShell>;
}
