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
import { leadColumns } from "./columns";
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

      <TableBox className="max-h-[calc(100dvh-9rem)] border-t border-zinc-200">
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
