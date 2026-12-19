import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * The one scroll box for a table. It scrolls both ways, so its header can stick to the
 * top and its horizontal scrollbar is always on screen. Pass a max height (for example
 * `max-h-[calc(100dvh-220px)]`) to tables that can be taller than the screen.
 */
const TableBox = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("relative w-full overflow-auto", className)} {...props} />
  )
)
TableBox.displayName = "TableBox"

/** A bare table. Wrap it in TableBox when it can overflow. */
const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, ...props }, ref) => (
  <table
    ref={ref}
    className={cn("w-full border-separate border-spacing-0 text-body tabular-nums", className)}
    {...props}
  />
))
Table.displayName = "Table"

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn(className)} {...props} />
))
TableHeader.displayName = "TableHeader"

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&>tr:last-child>td]:border-b-0", className)}
    {...props}
  />
))
TableBody.displayName = "TableBody"

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn("font-bold [&>tr>td]:sticky [&>tr>td]:bottom-0 [&>tr>td]:border-t [&>tr>td]:border-zinc-200 [&>tr>td]:bg-zinc-50", className)}
    {...props}
  />
))
TableFooter.displayName = "TableFooter"

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn("group/row hover:[&>td]:bg-zinc-50 data-[state=selected]:[&>td]:bg-zinc-50", className)}
    {...props}
  />
))
TableRow.displayName = "TableRow"

/** Header cell. Sticky to the top of its TableBox; `numeric` right-aligns it. */
const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean; stickyLeft?: boolean }
>(({ className, numeric, stickyLeft, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "sticky top-0 z-10 h-8 whitespace-nowrap border-b border-zinc-200 bg-zinc-50 px-3 text-left align-middle text-caption font-normal text-zinc-500",
      numeric && "text-right",
      stickyLeft && "left-0 z-20",
      className
    )}
    {...props}
  />
))
TableHead.displayName = "TableHead"

/** Body cell. `numeric` right-aligns it; `stickyLeft` keeps it visible when scrolling sideways. */
const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean; stickyLeft?: boolean }
>(({ className, numeric, stickyLeft, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "h-9 whitespace-nowrap border-b border-zinc-100 bg-white px-3 py-1.5 align-middle text-zinc-900",
      numeric && "text-right",
      stickyLeft && "sticky left-0 z-[5]",
      className
    )}
    {...props}
  />
))
TableCell.displayName = "TableCell"

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-3 text-caption text-zinc-500", className)}
    {...props}
  />
))
TableCaption.displayName = "TableCaption"

/** A single full-width row for "nothing here". */
function TableEmpty({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-10 text-center text-body text-zinc-500">
        {children}
      </td>
    </tr>
  )
}

export {
  TableBox,
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
  TableEmpty,
}
