"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * A menu panel drawn on <body> at fixed coordinates under its trigger, so a card with
 * rounded corners, a scrolling tab row or a table box can never clip it.
 * Closes on a click outside, Escape, page scroll or resize.
 */
export function Floating({ anchorRef, open, onClose, align = "left", className, children }: {
  anchorRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  align?: "left" | "right";
  className?: string;
  children: React.ReactNode;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<React.CSSProperties | null>(null);

  React.useLayoutEffect(() => {
    if (!open) return setPos(null);
    const r = anchorRef.current?.getBoundingClientRect();
    if (!r) return;
    const top = r.bottom + 4;
    setPos({
      top,
      maxHeight: Math.max(160, window.innerHeight - top - 8),
      ...(align === "right"
        ? { right: Math.max(8, window.innerWidth - r.right) }
        : { left: Math.max(8, Math.min(r.left, window.innerWidth - 216)) }),
    });
  }, [open, align, anchorRef]);

  React.useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) =>
      t instanceof Node && (panelRef.current?.contains(t) || anchorRef.current?.contains(t));
    const down = (e: MouseEvent) => { if (!inside(e.target)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const scroll = (e: Event) => { if (!inside(e.target)) onClose(); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [open, onClose, anchorRef]);

  if (!open || !pos) return null;
  return createPortal(
    <div
      ref={panelRef}
      style={pos}
      className={cn(
        "fixed z-50 min-w-52 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-1 text-body text-zinc-900 shadow-[0_4px_16px_rgb(0_0_0/0.08)]",
        className
      )}
    >
      {children}
    </div>,
    document.body
  );
}

/** One row in a Floating menu. */
export function FloatingItem({ children, onClick, critical = false, active = false, title }: {
  children: React.ReactNode;
  onClick: () => void;
  critical?: boolean;
  active?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-left text-body hover:bg-zinc-100",
        critical && "text-red-700 hover:bg-red-50",
        active && "font-bold"
      )}
    >
      {children}
    </button>
  );
}
