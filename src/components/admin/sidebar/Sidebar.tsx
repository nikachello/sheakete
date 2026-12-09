"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  Menu,
  Activity,
  LogOut,
  Settings,
  CalendarCheck,
  Banknote,
  Receipt,
  TrendingUp,
  Target,
  Container,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logoutAdmin } from "@/actions/admin/auth-actions";
import { useState } from "react";

// Daily work first, then money, then marketing and setup.
const menuItems = [
  { label: "დღეს", icon: CalendarCheck, href: "/admin/today" },
  { label: "ლიდები", icon: Users, href: "/admin/leads" },
  { label: "შეკვეთები", icon: ShoppingCart, href: "/admin/orders" },
  { label: "კურიერთან ანგარიში", icon: Banknote, href: "/admin/remittances" },
  { label: "მარაგები", icon: Package, href: "/admin/stocks" },
  { label: "შესყიდვები", icon: Container, href: "/admin/purchases" },
  { label: "მიმოხილვა", icon: LayoutDashboard, href: "/admin/dashboard" },
  { label: "ფინანსები", icon: TrendingUp, href: "/admin/finances" },
  { label: "ხარჯები", icon: Receipt, href: "/admin/expenses" },
  { label: "Analytics", icon: Activity, href: "/admin/analytics" },
  { label: "Meta tracking", icon: Target, href: "/admin/tracking" },
  { label: "პარამეტრები", icon: Settings, href: "/admin/settings" },
] as { label: string; icon: typeof Activity; href: string; badge?: number }[];

// Reusable Navigation Content
const SidebarContent = ({ shopName }: { shopName: string }) => {
  const pathname = usePathname();

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Brand Header */}
      <div className="h-16 flex items-center px-6 border-b border-zinc-100">
        <div className="flex items-center gap-2.5">
          <div className="size-6 bg-black rounded flex items-center justify-center">
            <div className="size-2 bg-white rotate-45" />
          </div>
          <span className="font-bold text-sm tracking-tight text-zinc-900 uppercase">
            {shopName}
          </span>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto py-6 px-3 space-y-8">
        <div>
          <p className="px-3 text-[10px] font-semibold text-zinc-400 uppercase tracking-widest mb-4">
            Management
          </p>
          <nav className="space-y-1">
            {menuItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center justify-between px-3 py-2 rounded-md transition-all duration-200",
                    isActive
                      ? "bg-zinc-100 text-zinc-900"
                      : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <item.icon className="size-4" />
                    <span className="text-sm font-medium">{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="bg-black text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Session (single owner login until personal accounts exist) */}
      <div className="p-4 border-t border-zinc-100">
        <form action={logoutAdmin}>
          <button
            type="submit"
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-zinc-500 hover:text-zinc-900 rounded-md hover:bg-zinc-50"
          >
            <LogOut className="size-3.5" />
            გასვლა
          </button>
        </form>
      </div>
    </div>
  );
};

export const Sidebar = ({ shopName }: { shopName: string }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {/* MOBILE TRIGGER (Visible only on small screens) */}
      <div className="lg:hidden fixed top-4 left-4 z-50">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="p-2 bg-white border border-zinc-200 rounded-md shadow-sm"
        >
          <Menu className="size-5" />
        </button>
      </div>

      {/* MOBILE OVERLAY/DRAWER */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setIsOpen(false)}
          />
          {/* Drawer Content */}
          <div className="fixed inset-y-0 left-0 w-64 bg-white shadow-xl animate-in slide-in-from-left duration-300">
            <SidebarContent shopName={shopName} />
          </div>
        </div>
      )}

      {/* DESKTOP SIDEBAR (Hidden on mobile, visible on lg+) */}
      <aside className="hidden lg:flex flex-col h-screen w-64 sticky top-0 border-r border-zinc-200 shrink-0">
        <SidebarContent shopName={shopName} />
      </aside>
    </>
  );
};
