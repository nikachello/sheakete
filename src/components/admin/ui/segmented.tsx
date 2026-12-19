"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Floating, FloatingItem } from "@/components/admin/ui/floating";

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
  const ref = React.useRef<HTMLButtonElement>(null);
  const shown = options.slice(0, visible);
  const rest = options.slice(visible);
  const activeInRest = rest.find((o) => o.value === value);

  const close = React.useCallback(() => setOpen(false), []);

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
        <>
          <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} className={itemClass(!!activeInRest)} aria-expanded={open}>
            {activeInRest ? content(activeInRest) : "მეტი"}
            <ChevronDown className="size-3.5" />
          </button>
          <Floating anchorRef={ref} open={open} onClose={close} className="min-w-44">
            {rest.map((o) => (
              <FloatingItem key={o.value} title={o.title} active={o.value === value}
                onClick={() => { onChange(o.value); setOpen(false); }}>
                {content(o)}
              </FloatingItem>
            ))}
          </Floating>
        </>
      )}
    </div>
  );
}

/** The same look for links (server-rendered filters). */
export function SegmentLink({ active, children, ...props }: React.ComponentProps<"a"> & { active: boolean }) {
  return <a {...props} aria-current={active ? "page" : undefined} className={itemClass(active)}>{children}</a>;
}
