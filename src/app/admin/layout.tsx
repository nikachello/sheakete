import React from "react";
import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { getSettings } from "@/services/settings/settings.service";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { currentStaff } from "@/lib/admin-auth";
import { ROLE_LABELS, sectionsFor } from "@/lib/staff";

// Each page sets its own name; the admin is never for search engines.
export const metadata: Metadata = {
  title: { template: "%s · ადმინი", default: "ადმინი" },
  robots: { index: false, follow: false },
};

// Reads settings from the database: never prerender at build time.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Only the (non-secret) shop name is read here, so this is safe on the login page too.
  // A database hiccup must not take the whole admin down.
  const [{ shopName }, viewer] = await Promise.all([
    getSettings().catch(() => DEFAULT_SETTINGS),
    currentStaff().catch(() => null),
  ]);
  // The sidebar lists only what this person may open; pages and actions check again on their own.
  const user = viewer
    ? { name: viewer.name, role: ROLE_LABELS[viewer.role], sections: [...sectionsFor(viewer.role)] }
    : null;
  return <AdminShell shopName={shopName} user={user}>{children}</AdminShell>;
}
