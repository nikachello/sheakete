import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type StatTone = "default" | "critical" | "warning" | "success";

const VALUE_TONE: Record<StatTone, string> = {
  default: "text-zinc-900",
  critical: "text-red-700",
  warning: "text-amber-700",
  success: "text-green-700",
};

/** A row of figures inside one card, split by thin lines (Shopify analytics style). */
export function StatGrid({ children, className, columns = 4 }: { children: React.ReactNode; className?: string; columns?: 2 | 3 | 4 | 5 }) {
  const cols = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4", 5: "sm:grid-cols-3 lg:grid-cols-5" }[columns];
  return (
    // Two per row on a phone (a lone last figure takes the whole row), so four figures are not a full screen.
    <div className={cn(
      "grid grid-cols-2 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200 gap-px",
      "max-sm:[&>*:last-child:nth-child(odd)]:col-span-2",
      cols, className)}>
      {children}
    </div>
  );
}

/** One figure: a label, a 16px value, and an optional hint. */
export function Stat({ label, value, hint, tone = "default", href, children }: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: StatTone;
  href?: string;
  children?: React.ReactNode;
}) {
  const body = (
    <>
      <div className="text-body text-zinc-500">{label}</div>
      <div className={cn("mt-1 text-stat font-bold tabular-nums", VALUE_TONE[tone])}>{value}</div>
      {hint && <div className="mt-0.5 text-caption text-zinc-500">{hint}</div>}
      {children}
    </>
  );
  const cls = "block min-w-0 bg-white px-3 py-3 sm:px-4";
  if (href) {
    return href.startsWith("#")
      ? <a href={href} className={cn(cls, "transition-colors duration-100 hover:bg-zinc-50")}>{body}</a>
      : <Link href={href} className={cn(cls, "transition-colors duration-100 hover:bg-zinc-50")}>{body}</Link>;
  }
  return <div className={cls}>{body}</div>;
}

/** Signed change against a previous period, in words and color only. */
export function Change({ value, inverse = false }: { value: number | null; inverse?: boolean }) {
  if (value == null || !Number.isFinite(value)) return <span className="text-zinc-400">—</span>;
  const flat = Math.abs(value) < 0.05;
  const good = inverse ? value < 0 : value > 0;
  return (
    <span className={flat ? "text-zinc-500" : good ? "text-green-700" : "text-red-700"}>
      {value > 0 ? "+" : value < 0 ? "−" : ""}{Math.abs(value).toFixed(1)}%
    </span>
  );
}
