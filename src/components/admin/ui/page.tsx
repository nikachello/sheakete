import * as React from "react";
import { cn } from "@/lib/utils";

/** The standard page: a title row, then sections 20px apart. */
export function Page({ title, subtitle, actions, children, className, wide = false, fill = false }: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** List pages (tables) use the full width. */
  wide?: boolean;
  /** On desktop the page fills the window and its last child (a table card) takes the rest. */
  fill?: boolean;
}) {
  return (
    <div className={cn(
      "mx-auto w-full space-y-5",
      wide ? "max-w-none" : "max-w-[1200px]",
      fill && "lg:flex lg:h-[calc(100dvh-3.5rem)] lg:flex-col lg:gap-5 lg:space-y-0",
      className
    )}>
      <PageHeader title={title} subtitle={subtitle} actions={actions} />
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-title font-bold text-zinc-900">{title}</h1>
        {subtitle && <p className="mt-0.5 text-body text-zinc-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A small gray heading that splits a card or a form into parts. */
export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("text-caption text-zinc-500", className)}>{children}</h3>;
}

/** Plain "nothing here" text. */
export function EmptyState({ children, action, className }: { children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("py-3 text-body text-zinc-500", className)}>
      <p>{children}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
