"use client";

import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  getFilteredRowModel,
  flexRender,
  SortingState,
  PaginationState,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { Lead } from "@/types/leads";
import { leadColumns, LeadActions, StatusBadge } from "./columns";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatPhone } from "@/lib/phone";
import { formatMoney } from "@/lib/money";
import {
  Table,
  TableBody,
  TableBox,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/admin/ui/segmented";
import { Pagination } from "@/components/admin/ui/pagination";

interface Props {
  leads: Lead[];
}

// The list opens on leads still to be called; finished ones are one click away.
const VIEWS = {
  open: { label: "დასარეკი", statuses: ["PENDING", "NO_ANSWER", "CALLBACK"] },
  cancelled: { label: "გაუქმებული", statuses: ["CANCELLED"] },
  all: { label: "ყველა", statuses: null },
} as const;
type View = keyof typeof VIEWS;

export function LeadsTable({ leads }: Props) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [view, setView] = useState<View>("open");
  const shown = useMemo(() => {
    const allowed = VIEWS[view].statuses as readonly string[] | null;
    return allowed ? leads.filter((l) => allowed.includes(l.status)) : leads;
  }, [leads, view]);
  const countFor = (v: View) => {
    const st = VIEWS[v].statuses as readonly string[] | null;
    return st ? leads.filter((l) => st.includes(l.status)).length : leads.length;
  };
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 25,
  });

  const table = useReactTable({
    data: shown,
    columns: leadColumns,
    state: { sorting, globalFilter, pagination },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-2 py-1.5">
        <Segmented
          label="ლიდების ფილტრი"
          value={view}
          onChange={(v) => { setView(v); setPagination((p) => ({ ...p, pageIndex: 0 })); }}
          options={(Object.keys(VIEWS) as View[]).map((v) => ({ value: v, label: VIEWS[v].label, count: countFor(v) }))}
        />
      </div>
      <div className="px-3 py-2">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
          <Input
            placeholder="ძებნა: სახელი, ტელეფონი, პროდუქტი"
            aria-label="ძებნა"
            value={globalFilter ?? ""}
            onChange={(e) => setGlobalFilter(e.target.value)}
            className="pl-8"
          />
        </div>
      </div>

      {/* Phone: one card per lead; the call buttons sit under the number. */}
      <ul className="divide-y divide-zinc-100 border-t border-zinc-200 sm:hidden">
        {table.getRowModel().rows.length === 0 && (
          <li className="px-3 py-6 text-center text-zinc-500">{globalFilter ? "შედეგები არ მოიძებნა." : "აქტიური ლიდები არ გყავთ."}</li>
        )}
        {table.getRowModel().rows.map(({ original: l }) => (
          <li key={l.id} className="space-y-1.5 px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Link href={`/admin/orders/${l.id}`} className="truncate font-bold">{l.customerName}</Link>
                {l.blocked && <Badge tone="critical">შავი სია</Badge>}
              </span>
              <StatusBadge lead={l} />
            </div>
            <div className="text-zinc-600">
              <a href={`tel:${l.customerPhone}`} className="tabular-nums text-zinc-900 underline underline-offset-2">{formatPhone(l.customerPhone)}</a>
              {" · "}{l.productTitle ?? "—"} · <span className="tabular-nums">{formatMoney(l.expectedPrice)}</span>
            </div>
            <LeadActions lead={l} />
          </li>
        ))}
      </ul>

      <TableBox className="hidden max-h-[calc(100dvh-9rem)] border-t border-zinc-200 sm:block">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header, i) => (
                  <TableHead key={header.id} stickyLeft={i === 0}
                    numeric={(header.column.columnDef.meta as { numeric?: boolean } | undefined)?.numeric}>
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} data-state={row.getIsSelected() && "selected"}>
                  {row.getVisibleCells().map((cell, i) => (
                    <TableCell key={cell.id} stickyLeft={i === 0}
                      numeric={(cell.column.columnDef.meta as { numeric?: boolean } | undefined)?.numeric}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableEmpty colSpan={leadColumns.length}>
                {globalFilter ? "შედეგები არ მოიძებნა." : "აქტიური ლიდები არ გყავთ."}
              </TableEmpty>
            )}
          </TableBody>
        </Table>
      </TableBox>

      <Pagination
        pageIndex={table.getState().pagination.pageIndex}
        pageSize={table.getState().pagination.pageSize}
        total={table.getFilteredRowModel().rows.length}
        onPageChange={(i) => table.setPageIndex(i)}
        onPageSizeChange={(size) => setPagination({ pageIndex: 0, pageSize: size })}
      />
    </div>
  );
}
