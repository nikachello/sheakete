"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type SegmentOption<T extends string> = { value: T; label: React.ReactNode; count?: number; title?: string };

const itemClass = (active: boolean) =>
  cn(
    "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-body transition-colors duration-100",
    active ? "bg-zinc-200/70 font-bold text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
  );

/**
 * Polaris-style view tabs. Shows the first `visible` options; the rest go into a "მეტი" menu,
 * so the row never wraps.
 */
export function Segmented<T extends string>({ options, value, onChange, visible = 6, className, label }: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  visible?: number;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const shown = options.slice(0, visible);
  const rest = options.slice(visible);
  const activeInRest = rest.find((o) => o.value === value);

  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const content = (o: SegmentOption<T>) => (
    <>
      {o.label}
      {o.count != null && <span className="font-normal text-zinc-500">{o.count}</span>}
    </>
  );

  return (
    <div role="tablist" aria-label={label} className={cn("flex items-center gap-0.5 overflow-x-auto", className)}>
      {shown.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} title={o.title}
          onClick={() => onChange(o.value)} className={itemClass(o.value === value)}>
          {content(o)}
        </button>
      ))}
      {rest.length > 0 && (
        <div ref={ref} className="relative">
          <button type="button" onClick={() => setOpen((v) => !v)} className={itemClass(!!activeInRest)} aria-expanded={open}>
            {activeInRest ? content(activeInRest) : "მეტი"}
            <ChevronDown className="size-3.5" />
          </button>
          {open && (
            <div className="absolute left-0 top-full z-30 mt-1 min-w-44 rounded-lg border border-zinc-200 bg-white p-1 shadow-[0_4px_16px_rgb(0_0_0/0.08)]">
              {rest.map((o) => (
                <button key={o.value} type="button" title={o.title}
                  onClick={() => { onChange(o.value); setOpen(false); }}
                  className={cn("flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-left text-body hover:bg-zinc-100", o.value === value && "font-bold")}>
                  {content(o)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The same look for links (server-rendered filters). */
export function SegmentLink({ active, children, ...props }: React.ComponentProps<"a"> & { active: boolean }) {
  return <a {...props} aria-current={active ? "page" : undefined} className={itemClass(active)}>{children}</a>;
}
