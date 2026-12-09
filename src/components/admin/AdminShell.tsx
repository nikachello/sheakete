"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/admin/sidebar/Sidebar";

export function AdminShell({ shopName, children }: { shopName: string; children: React.ReactNode }) {
  const path = usePathname();
  return (
    <div className="flex min-h-screen bg-zinc-50/50">
      {path.includes("shesvla") ? null : <Sidebar shopName={shopName} />}
      <div className="flex-1 pt-20 lg:pt-10 px-6 overflow-hidden">{children}</div>
    </div>
  );
}
