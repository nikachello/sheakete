"use client";

import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  flexRender,
  ColumnFiltersState,
  SortingState,
  VisibilityState,
} from "@tanstack/react-table";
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
import { useState, useMemo, useEffect, useRef } from "react";
import { Order } from "@prisma-client";
import { failedDeliveryCost, orderGrossRevenue, orderProfit } from "@/lib/order-financials";
import {
  Search,
  SlidersHorizontal,
  Columns3,
  X,
  Download,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect, CheckboxLabel } from "@/components/admin/ui/field";
import { Pagination } from "@/components/admin/ui/pagination";
import { cn } from "@/lib/utils";
import { getPresetFilters, PresetFilters } from "./filter-presets";
import { orderColumnsEnhanced, DEFAULT_HIDDEN_COLUMNS, type ColumnMeta } from "./column";
import { exportToCSV, exportToJSON, printReport } from "./export-utils";
import { formatMoney } from "@/lib/money";
import { PAYMENT_LABELS } from "@/lib/orders/payment-labels";
import { STAGE_LABELS } from "@/lib/orders/stages";

type DateRangeFilter = [Date | undefined, Date | undefined];

export function OrdersTableComplete({ orders }: { orders: Order[] }) {
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 50,
  });
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "createdAt", desc: true },
  ]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(DEFAULT_HIDDEN_COLUMNS);
  // Remember the column choice on this device.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("orders-columns");
      if (saved) setColumnVisibility({ ...DEFAULT_HIDDEN_COLUMNS, ...JSON.parse(saved), type: false });
    } catch {}
  }, []);
  const changeVisibility = (next: VisibilityState) => {
    setColumnVisibility(next);
    try { localStorage.setItem("orders-columns", JSON.stringify(next)); } catch {}
  };
  const [globalFilter, setGlobalFilter] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const enrichedOrders = useMemo(() => {
    return orders.map((order) => ({
      ...order,
      // Same rules as the Finances page: only delivered orders earn, a parcel
      // that came back costs the courier fees, everything else is 0 for now.
      profit:
        order.status === "DELIVERED"
          ? orderProfit(order)
          : order.status === "REFUSED" || order.status === "RETURNED"
            ? -failedDeliveryCost(order)
            : 0,
      revenue: order.status === "DELIVERED" ? orderGrossRevenue(order) : 0,
    }));
  }, [orders]);

  const table = useReactTable({
    data: enrichedOrders,
    columns: orderColumnsEnhanced,
    state: {
      pagination,
      columnFilters,
      sorting,
      columnVisibility,
      globalFilter,
    },
    onPaginationChange: setPagination,
    onColumnFiltersChange: setColumnFilters,
    onSortingChange: setSorting,
    onColumnVisibilityChange: (updater) =>
      changeVisibility(typeof updater === "function" ? updater(columnVisibility) : updater),
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    globalFilterFn: (row, columnId, filterValue) => {
      const search = filterValue.toLowerCase();
      const searchableFields = [
        row.original.customerName,
        row.original.customerPhone,
        row.original.productTitle,
        row.original.city,
        row.original.address,
        row.original.id,
      ];
      return searchableFields.some((field) =>
        field?.toLowerCase().includes(search)
      );
    },
  });

  const uniqueStatuses = useMemo(
    () => Array.from(new Set(orders.map((o) => o.status))),
    [orders]
  );

  const uniqueCities = useMemo(
    () => Array.from(new Set(orders.map((o) => o.city).filter(Boolean))),
    [orders]
  );

  const uniquePaymentStatuses = useMemo(
    () => Array.from(new Set(orders.map((o) => o.paymentStatus))),
    [orders]
  );

  const filteredRows = table.getFilteredRowModel().rows;
  const stats = useMemo(() => {
    const filtered = filteredRows.map((r) => r.original);
    return {
      totalOrders: filtered.length,
      totalRevenue: filtered.reduce((sum, o) => sum + (o.revenue || 0), 0),
      totalProfit: filtered.reduce((sum, o) => sum + (o.profit || 0), 0),
      averageOrderValue:
        filtered.length > 0
          ? filtered.reduce((sum, o) => sum + (o.revenue || 0), 0) /
            filtered.length
          : 0,
    };
  }, [filteredRows]);

  const handlePresetChange = (presetId: string | null) => {
    setActivePreset(presetId);
    if (presetId === null) {
      setColumnFilters([]);
    } else {
      const presetFilters = getPresetFilters(presetId);
      setColumnFilters(presetFilters);
    }
    setPagination({ pageIndex: 0, pageSize: pagination.pageSize });
  };

  const handleExportCSV = () => {
    const filteredData = table
      .getFilteredRowModel()
      .rows.map((r) => r.original);
    const timestamp = new Date().toISOString().split("T")[0];
    exportToCSV(filteredData, `orders-${timestamp}.csv`);
    setShowExportMenu(false);
  };

  const handleExportJSON = () => {
    const filteredData = table
      .getFilteredRowModel()
      .rows.map((r) => r.original);
    const timestamp = new Date().toISOString().split("T")[0];
    exportToJSON(filteredData, `orders-${timestamp}.json`);
    setShowExportMenu(false);
  };

  const handlePrint = () => {
    const filteredData = table
      .getFilteredRowModel()
      .rows.map((r) => r.original);
    printReport(filteredData);
    setShowExportMenu(false);
  };

  const filterCount = columnFilters.length;
  const visibleColumns = table.getVisibleLeafColumns().length;
  const margin = stats.totalRevenue > 0 ? ` (${((stats.totalProfit / stats.totalRevenue) * 100).toFixed(1)}%)` : "";

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white lg:min-h-0 lg:flex-1">
      {/* Views */}
      <div className="border-b border-zinc-200 px-2 py-1.5">
        <PresetFilters activePreset={activePreset} onPresetChange={handlePresetChange} />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
          <Input
            value={globalFilter ?? ""}
            onChange={(e) => {
              setGlobalFilter(e.target.value);
              setActivePreset(null);
            }}
            placeholder="ძებნა: სახელი, ტელეფონი, პროდუქტი, ქალაქი"
            className="pl-8 pr-8"
            aria-label="ძებნა"
          />
          {globalFilter && (
            <button
              onClick={() => setGlobalFilter("")}
              aria-label="ძებნის გასუფთავება"
              className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-zinc-400 hover:text-zinc-700"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <Button variant="outline" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}
          className={cn(showFilters && "bg-zinc-100")}>
          <SlidersHorizontal />
          ფილტრები
          {filterCount > 0 && <span className="font-normal text-zinc-500">{filterCount}</span>}
        </Button>

        <Popover open={showColumnSettings} onOpenChange={setShowColumnSettings}
          trigger={<><Columns3 />სვეტები</>}>
          <div className="flex items-center justify-between gap-3 px-2 pb-1.5 pt-1">
            <span className="text-caption text-zinc-500">სვეტები</span>
            <button className="text-caption text-zinc-600 underline underline-offset-2 hover:text-zinc-900"
              onClick={() => changeVisibility(DEFAULT_HIDDEN_COLUMNS)}>
              საწყისი
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {table.getAllLeafColumns().filter((c) => c.getCanHide()).map((column) => (
              <CheckboxLabel key={column.id} className="flex h-8 rounded-md px-2 hover:bg-zinc-100"
                checked={column.getIsVisible()} onChange={column.getToggleVisibilityHandler()}>
                {(column.columnDef.meta as ColumnMeta | undefined)?.title ??
                  (typeof column.columnDef.header === "string" ? column.columnDef.header : column.id)}
              </CheckboxLabel>
            ))}
          </div>
        </Popover>

        <Popover open={showExportMenu} onOpenChange={setShowExportMenu} align="right"
          trigger={<><Download />ექსპორტი</>}>
          {[
            ["CSV ფაილი", handleExportCSV],
            ["JSON ფაილი", handleExportJSON],
            ["ბეჭდვა", handlePrint],
          ].map(([label, fn]) => (
            <button key={label as string} onClick={fn as () => void}
              className="flex h-8 w-full items-center rounded-md px-2 text-left text-body hover:bg-zinc-100">
              {label as string}
            </button>
          ))}
        </Popover>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="grid gap-3 border-t border-zinc-200 bg-zinc-50 px-3 py-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="სტატუსი">
            <NativeSelect
              value={(table.getColumn("status")?.getFilterValue() as string) ?? ""}
              onChange={(e) => {
                table.getColumn("status")?.setFilterValue(e.target.value || undefined);
                setActivePreset(null);
              }}
            >
              <option value="">ყველა</option>
              {uniqueStatuses.map((status) => (
                <option key={status} value={status}>{STAGE_LABELS[status] ?? status}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="გადახდა">
            <NativeSelect
              value={(table.getColumn("paymentStatus")?.getFilterValue() as string) ?? ""}
              onChange={(e) => {
                table.getColumn("paymentStatus")?.setFilterValue(e.target.value || undefined);
                setActivePreset(null);
              }}
            >
              <option value="">ყველა</option>
              {uniquePaymentStatuses.map((status) => (
                <option key={status} value={status}>{PAYMENT_LABELS[status] ?? status}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="ქალაქი">
            <NativeSelect
              value={(table.getColumn("city")?.getFilterValue() as string) ?? ""}
              onChange={(e) => {
                table.getColumn("city")?.setFilterValue(e.target.value || undefined);
                setActivePreset(null);
              }}
            >
              <option value="">ყველა</option>
              {uniqueCities.map((city) => (
                <option key={city} value={city!}>{city}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="თარიღიდან">
            <Input
              type="date"
              onChange={(e) => {
                const value = e.target.value;
                table.getColumn("createdAt")?.setFilterValue((old: DateRangeFilter | undefined) => [value ? new Date(value) : undefined, old?.[1]]);
                setActivePreset(null);
              }}
            />
          </Field>
          <Field label="თარიღამდე">
            <Input
              type="date"
              onChange={(e) => {
                const value = e.target.value;
                table.getColumn("createdAt")?.setFilterValue((old: DateRangeFilter | undefined) => [old?.[0], value ? new Date(value) : undefined]);
                setActivePreset(null);
              }}
            />
          </Field>
          <Field label="ტიპი">
            <NativeSelect
              value={(table.getColumn("type")?.getFilterValue() as string) ?? ""}
              onChange={(e) => {
                table.getColumn("type")?.setFilterValue(e.target.value || undefined);
                setActivePreset(null);
              }}
            >
              <option value="">ყველა</option>
              <option value="LEAD">ლიდი</option>
              <option value="ORDER">შეკვეთა</option>
            </NativeSelect>
          </Field>
          {filterCount > 0 && (
            <div className="sm:col-span-3 lg:col-span-6">
              <Button variant="link" size="sm" onClick={() => { setColumnFilters([]); setActivePreset(null); }}>
                ფილტრების გასუფთავება
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Filtered totals */}
      <div className="border-t border-zinc-200 px-3 py-1.5 text-caption text-zinc-500">
        {stats.totalOrders} შეკვეთა · შემოსავალი {formatMoney(stats.totalRevenue)} · მოგება {formatMoney(stats.totalProfit)}{margin} · საშუალო {formatMoney(stats.averageOrderValue)}
      </div>

      {/* Table: one scroll box, sticky header, sticky first column */}
      <TableBox className="max-h-[70dvh] border-t border-zinc-200 lg:max-h-none lg:min-h-0 lg:flex-1">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h) => {
                  const meta = h.column.columnDef.meta as ColumnMeta | undefined;
                  const sorted = h.column.getIsSorted();
                  const canSort = h.column.getCanSort();
                  return (
                    <TableHead
                      key={h.id}
                      numeric={meta?.numeric}
                      stickyLeft={meta?.sticky}
                      title={meta?.title}
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                      onClick={canSort ? h.column.getToggleSortingHandler() : undefined}
                      className={cn(canSort && "cursor-pointer select-none hover:text-zinc-900", sorted && "text-zinc-900")}
                    >
                      <span className={cn("inline-flex items-center gap-1", meta?.numeric && "flex-row-reverse")}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {sorted === "asc" && <ChevronUp className="size-3" />}
                        {sorted === "desc" && <ChevronDown className="size-3" />}
                      </span>
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableEmpty colSpan={visibleColumns}>
                შეკვეთები არ მოიძებნა.
                {(filterCount > 0 || globalFilter) && (
                  <div className="mt-2">
                    <Button variant="outline" size="sm" onClick={() => { setColumnFilters([]); setGlobalFilter(""); setActivePreset(null); }}>
                      ფილტრების გასუფთავება
                    </Button>
                  </div>
                )}
              </TableEmpty>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as ColumnMeta | undefined;
                    return (
                      <TableCell key={cell.id} numeric={meta?.numeric} stickyLeft={meta?.sticky}
                        className={cell.column.id === "actions" ? "w-px py-0 pr-1.5" : undefined}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableBox>

      <Pagination
        pageIndex={pagination.pageIndex}
        pageSize={pagination.pageSize}
        total={table.getFilteredRowModel().rows.length}
        onPageChange={(i) => table.setPageIndex(i)}
        onPageSizeChange={(size) => setPagination({ pageIndex: 0, pageSize: size })}
      />
    </div>
  );
}

/** A secondary button that opens a small menu under it; closes on outside click. */
function Popover({ open, onOpenChange, trigger, children, align = "left" }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: "left" | "right";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onOpenChange(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onOpenChange(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open, onOpenChange]);
  return (
    <div ref={ref} className="relative">
      <Button variant="outline" onClick={() => onOpenChange(!open)} aria-expanded={open} className={cn(open && "bg-zinc-100")}>
        {trigger}
      </Button>
      {open && (
        <div className={cn(
          "absolute top-full z-30 mt-1 min-w-52 rounded-lg border border-zinc-200 bg-white p-1 shadow-[0_4px_16px_rgb(0_0_0/0.08)]",
          align === "right" ? "right-0" : "left-0"
        )}>
          {children}
        </div>
      )}
    </div>
  );
}
