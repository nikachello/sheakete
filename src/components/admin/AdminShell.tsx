"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Toaster } from "sonner";
import { Sidebar, type SidebarUser } from "@/components/admin/sidebar/Sidebar";
import { ConfirmProvider } from "@/components/admin/ui/confirm";

export function AdminShell({ shopName, user, children }: { shopName: string; user: SidebarUser | null; children: React.ReactNode }) {
  const path = usePathname();
  const login = path.includes("shesvla");
  return (
    <div className="admin-root flex min-h-screen bg-zinc-100 text-body text-zinc-900">
      {login || !user ? null : <Sidebar shopName={shopName} user={user} />}
      {/* min-w-0 (not overflow-hidden) so wide tables scroll inside their own box. */}
      <main className="min-w-0 flex-1 px-4 pb-8 pt-16 sm:px-6 lg:pt-6">
        <ConfirmProvider>{children}</ConfirmProvider>
      </main>
      <Toaster
        position="bottom-right"
        toastOptions={{ className: "!rounded-lg !border !border-zinc-200 !bg-white !text-body !text-zinc-900 !shadow-[0_4px_16px_rgb(0_0_0/0.08)]" }}
      />
    </div>
  );
}
