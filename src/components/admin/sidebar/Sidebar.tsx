"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  MessageSquare,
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
  PhoneCall,
  UserCog,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logoutAdmin } from "@/actions/admin/auth-actions";
import { useState } from "react";
import type { Section } from "@/lib/staff";

type Item = { label: string; icon: typeof Activity; href: string };

/** Who is signed in and which sections they may open. */
export type SidebarUser = { name: string; role: string; sections: Section[] };

// "/admin/orders" → "orders": each link belongs to the section its path names.
const sectionOf = (href: string) => href.split("/")[2] as Section;

// Daily work first, then money and stock, then marketing and setup.
const groups: { title: string; items: Item[] }[] = [
  {
    title: "სამუშაო",
    items: [
      { label: "დღეს", icon: CalendarCheck, href: "/admin/today" },
      { label: "ზარები", icon: PhoneCall, href: "/admin/calls" },
      { label: "ლიდები", icon: Users, href: "/admin/leads" },
      { label: "შეკვეთები", icon: ShoppingCart, href: "/admin/orders" },
      { label: "SMS", icon: MessageSquare, href: "/admin/sms" },
    ],
  },
  {
    title: "ფული და მარაგი",
    items: [
      { label: "კურიერთან ანგარიში", icon: Banknote, href: "/admin/remittances" },
      { label: "მარაგი", icon: Package, href: "/admin/stocks" },
      { label: "შესყიდვები", icon: Container, href: "/admin/purchases" },
      { label: "ფინანსები", icon: TrendingUp, href: "/admin/finances" },
      { label: "ხარჯები", icon: Receipt, href: "/admin/expenses" },
    ],
  },
  {
    title: "სხვა",
    items: [
      { label: "საიტის ანალიტიკა", icon: Activity, href: "/admin/analytics" },
      { label: "Meta-ს თრექინგი", icon: Target, href: "/admin/tracking" },
      { label: "პარამეტრები", icon: Settings, href: "/admin/settings" },
      { label: "თანამშრომლები", icon: UserCog, href: "/admin/staff" },
    ],
  },
];

const linkClass = (active: boolean) =>
  cn(
    "flex h-8 items-center gap-2 rounded-lg px-2 text-body transition-colors duration-100",
    active
      ? "bg-white font-bold text-zinc-900 shadow-[0_0_0_1px_theme(colors.zinc.200)]"
      : "text-zinc-700 hover:bg-zinc-200/60 hover:text-zinc-900"
  );

const SidebarContent = ({ shopName, user, onNavigate }: { shopName: string; user: SidebarUser; onNavigate?: () => void }) => {
  const pathname = usePathname();
  const visible = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => user.sections.includes(sectionOf(i.href))) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="flex h-full flex-col bg-zinc-50">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-zinc-200 px-4">
        <div className="flex size-5 items-center justify-center rounded bg-zinc-900">
          <div className="size-1.5 rotate-45 bg-white" />
        </div>
        <span className="truncate text-heading font-bold text-zinc-900">{shopName}</span>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
        {visible.map((group) => (
          <div key={group.title}>
            <p className="mb-1 px-2 text-caption text-zinc-500">{group.title}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link key={item.href} href={item.href} onClick={onNavigate} className={linkClass(active)}
                    aria-current={active ? "page" : undefined}>
                    <item.icon className={cn("size-4 shrink-0", active ? "text-zinc-900" : "text-zinc-500")} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Who is signed in */}
      <div className="shrink-0 border-t border-zinc-200 p-2">
        <p className="truncate px-2 pb-1 text-caption text-zinc-500">
          {user.name === user.role ? user.name : `${user.name} · ${user.role}`}
        </p>
        <form action={logoutAdmin}>
          <button type="submit" className={cn(linkClass(false), "w-full")}>
            <LogOut className="size-4 text-zinc-500" />
            გასვლა
          </button>
        </form>
      </div>
    </div>
  );
};

export const Sidebar = ({ shopName, user }: { shopName: string; user: SidebarUser }) => {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();

  // Close the drawer after navigating.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setIsOpen(false);
  }

  return (
    <>
      <div className="fixed left-4 top-4 z-40 lg:hidden">
        <button
          onClick={() => setIsOpen(true)}
          aria-label="მენიუ"
          className="grid size-8 place-items-center rounded-lg border border-zinc-300 bg-white text-zinc-700"
        >
          <Menu className="size-4" />
        </button>
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="fixed inset-0 bg-black/30" onClick={() => setIsOpen(false)} />
          <div className="fixed inset-y-0 left-0 w-60 border-r border-zinc-200 duration-150 animate-in slide-in-from-left">
            <button onClick={() => setIsOpen(false)} aria-label="დახურვა"
              className="absolute right-2 top-2.5 z-10 grid size-7 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-200/60">
              <X className="size-4" />
            </button>
            <SidebarContent shopName={shopName} user={user} onNavigate={() => setIsOpen(false)} />
          </div>
        </div>
      )}

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-zinc-200 lg:flex">
        <SidebarContent shopName={shopName} user={user} />
      </aside>
    </>
  );
};
