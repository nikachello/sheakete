"use client";

import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  flexRender,
  ColumnFiltersState,
  RowSelectionState,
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
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { Floating } from "@/components/admin/ui/floating";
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
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect, CheckboxLabel } from "@/components/admin/ui/field";
import { Pagination } from "@/components/admin/ui/pagination";
import { cn } from "@/lib/utils";
import { getPresetFilters, PresetFilters, presetCounts, presetsFor } from "./filter-presets";
import { orderColumnsEnhanced, DEFAULT_HIDDEN_COLUMNS, NARROW_HIDDEN_COLUMNS, type ColumnMeta } from "./column";
import { exportToCSV, printReport } from "./export-utils";
import { formatMoney } from "@/lib/money";
import { OrderFlagBadges } from "./column";
import type { OrderFlag } from "@/lib/order-flags";
import { packingListHtml } from "@/lib/packing-list";
import { formatDate, formatDateTime } from "@/lib/format-date";
import { formatPhone } from "@/lib/phone";
import Link from "next/link";
import { OrderStageCell } from "./OrderStageCell";
import { OrderEditButton } from "../OrderEditDialog";
import { OrderHistoryButton } from "../OrderHistoryDialog";
import { shipOrders } from "@/actions/admin/orders-actions";
import { DelayedSmsButton } from "@/components/admin/sms/DelayedSmsButton";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PAYMENT_LABELS } from "@/lib/orders/payment-labels";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { PRESET_LABELS, RANGE_PRESETS, presetDays, type RangePreset } from "@/lib/periods";
import { dayInZone } from "@/lib/ad-spend";
import { unitTotals } from "@/lib/units";

const CUSTOM = "custom";
type PeriodChoice = "" | RangePreset | typeof CUSTOM;

/** Only digits, without the country code: "+995 555 12 34 56" and "555123456" are the same number. */
const phoneDigits = (s: string) => s.replace(/\D/g, "").replace(/^995/, "");

/** The "ყურადღება" view: only orders with a flag. Not a tab, so it works with any tab layout. */
const ATTENTION = "attention";

export function OrdersTableComplete({ orders, flags = {}, today, timeZone }: {
  orders: Order[];
  /** Attention flags by order id (orders without any are left out). */
  flags?: Record<string, OrderFlag[]>;
  /** Today in the shop's time zone, "YYYY-MM-DD". */
  today: string;
  timeZone: string;
}) {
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
      if (saved) setColumnVisibility({ ...DEFAULT_HIDDEN_COLUMNS, ...JSON.parse(saved), type: false, flags: false });
      // No saved choice yet: on a laptop-width screen start with fewer columns.
      else if (window.innerWidth < 1500) setColumnVisibility({ ...DEFAULT_HIDDEN_COLUMNS, ...NARROW_HIDDEN_COLUMNS });
    } catch {}
  }, []);
  const changeVisibility = (next: VisibilityState) => {
    setColumnVisibility(next);
    try { localStorage.setItem("orders-columns", JSON.stringify(next)); } catch {}
  };
  const [globalFilter, setGlobalFilter] = useState("");
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [shipping, setShipping] = useState(false);
  const router = useRouter();
  const [showFilters, setShowFilters] = useState(false);
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);

  // The period applies before everything else, so the tab counts and the totals follow it.
  const [periodChoice, setPeriodChoice] = useState<PeriodChoice>("");
  const [customDays, setCustomDays] = useState({ from: "", to: "" });
  const days = useMemo(
    () => (periodChoice === "" ? null : periodChoice === CUSTOM ? customDays : presetDays(periodChoice, today)),
    [periodChoice, customDays, today],
  );

  const enrichedOrders = useMemo(() => {
    const inPeriod = days && (days.from || days.to)
      ? orders.filter((o) => {
          const day = dayInZone(new Date(o.createdAt), timeZone);
          return (!days.from || day >= days.from) && (!days.to || day <= days.to);
        })
      : orders;
    return inPeriod.map((order) => ({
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
      flags: flags[order.id] ?? [],
    }));
  }, [orders, flags, timeZone, days]);

  const table = useReactTable({
    data: enrichedOrders,
    columns: orderColumnsEnhanced,
    state: {
      pagination,
      columnFilters,
      sorting,
      columnVisibility,
      globalFilter,
      rowSelection,
    },
    // Rows are known by order id, so a selection survives sorting, paging and a reload of the list.
    getRowId: (row) => row.id,
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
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
      if (searchableFields.some((field) => field?.toLowerCase().includes(search))) return true;
      // A phone typed with spaces, dashes or +995 still finds the order.
      const digits = /^[\d\s+()-]+$/.test(search) ? phoneDigits(search) : "";
      return digits.length >= 3 && phoneDigits(row.original.customerPhone ?? "").includes(digits);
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
    const sold = unitTotals(filtered);
    return {
      units: sold.units,
      delivered: sold.delivered,
      unitsPerOrder: sold.perOrder,
      totalOrders: filtered.length,
      totalRevenue: filtered.reduce((sum, o) => sum + (o.revenue || 0), 0),
      totalProfit: filtered.reduce((sum, o) => sum + (o.profit || 0), 0),
      // Per delivered order: revenue only comes from those.
      averageOrderValue: sold.delivered > 0 ? filtered.reduce((sum, o) => sum + (o.revenue || 0), 0) / sold.delivered : 0,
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

  const handlePrint = () => {
    const filteredData = table
      .getFilteredRowModel()
      .rows.map((r) => r.original);
    printReport(filteredData);
    setShowExportMenu(false);
  };

  const presets = useMemo(() => presetsFor(enrichedOrders), [enrichedOrders]);
  const counts = useMemo(() => presetCounts(enrichedOrders), [enrichedOrders]);
  const attentionCount = useMemo(() => enrichedOrders.filter((o) => o.flags.length > 0).length, [enrichedOrders]);
  const showAttention = () => {
    if (activePreset === ATTENTION) return handlePresetChange(null);
    setActivePreset(ATTENTION);
    setColumnFilters([{ id: "flags", value: true }]);
    setPagination({ pageIndex: 0, pageSize: pagination.pageSize });
  };

  // ── Bulk actions on ticked orders ──
  const selected = useMemo(() => enrichedOrders.filter((o) => rowSelection[o.id]), [enrichedOrders, rowSelection]);
  const toShip = selected.filter((o) => o.status === "CONFIRMED");
  const onTheWay = selected.filter((o) => o.status === "SHIPPED");

  const printPackingList = () => {
    const w = window.open("", "_blank");
    if (!w) return toast.error("ბრაუზერმა ახალი ფანჯარა დაბლოკა. დაუშვით ამ საიტისთვის და სცადეთ თავიდან.");
    w.document.write(packingListHtml(selected, formatDateTime(new Date())));
    w.document.close();
    w.focus();
    w.print();
  };

  const shipSelected = async () => {
    if (shipping || toShip.length === 0) return;
    setShipping(true);
    try {
      const res = await shipOrders(toShip.map((o) => o.id));
      if (!res.success) return void toast.error(res.error);
      if (res.shipped > 0) toast.success(`${res.shipped} შეკვეთა მოინიშნა გაგზავნილად`);
      if (res.failed.length > 0) {
        const names = res.failed.map((f) => toShip.find((o) => o.id === f.id)?.customerName ?? f.id).join(", ");
        toast.error(`${res.failed.length} ვერ მოინიშნა: ${names}. ${res.failed[0].error}`);
      }
      // Keep only the ones that did not move, so they can be looked at.
      setRowSelection(Object.fromEntries(res.failed.map((f) => [f.id, true])));
      router.refresh();
    } finally {
      setShipping(false);
    }
  };
  const filterCount = columnFilters.length;
  const visibleColumns = table.getVisibleLeafColumns().length;
  const margin = stats.totalRevenue > 0 ? ` (${((stats.totalProfit / stats.totalRevenue) * 100).toFixed(1)}%)` : "";

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white lg:min-h-0 lg:flex-1">
      {/* Views */}
      <div className="border-b border-zinc-200 px-2 py-1.5">
        <PresetFilters presets={presets} activePreset={activePreset} onPresetChange={handlePresetChange} counts={counts} />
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

        {periodChoice === CUSTOM && (
          <>
            <Input type="date" className="w-auto" aria-label="თარიღიდან" value={customDays.from} max={customDays.to || today}
              onChange={(e) => { setCustomDays((d) => ({ ...d, from: e.target.value })); setPagination((p) => ({ ...p, pageIndex: 0 })); }} />
            <Input type="date" className="w-auto" aria-label="თარიღამდე" value={customDays.to} min={customDays.from} max={today}
              onChange={(e) => { setCustomDays((d) => ({ ...d, to: e.target.value })); setPagination((p) => ({ ...p, pageIndex: 0 })); }} />
          </>
        )}
        <Button variant="outline" onClick={showAttention} aria-pressed={activePreset === ATTENTION}
          title="შეკვეთები, რომლებსაც დღეს ყურადღება სჭირდება: დიდხანს გასაგზავნი, დაგვიანებული ამანათი, კურიერს არ ჩაურიცხავს"
          className={cn(activePreset === ATTENTION ? "border-amber-300 bg-amber-50 text-amber-900" : attentionCount > 0 && "text-amber-800")}>
          <TriangleAlert />
          ყურადღება
          <span className="font-normal tabular-nums">{attentionCount}</span>
        </Button>

        <NativeSelect className="w-auto" aria-label="პერიოდი" value={periodChoice}
          onChange={(e) => { setPeriodChoice(e.target.value as PeriodChoice); setPagination((p) => ({ ...p, pageIndex: 0 })); }}>
          <option value="">ყველა დრო</option>
          {RANGE_PRESETS.map((p) => <option key={p} value={p}>{PRESET_LABELS[p]}</option>)}
          <option value={CUSTOM}>თარიღების არჩევა</option>
        </NativeSelect>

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
          <div>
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
            ["Excel (CSV ფაილი)", handleExportCSV],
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
        <div className="grid gap-3 border-t border-zinc-200 bg-zinc-50 px-3 py-3 sm:grid-cols-2 lg:grid-cols-4">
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
            <div className="sm:col-span-2 lg:col-span-4">
              <Button variant="link" size="sm" onClick={() => { setColumnFilters([]); setActivePreset(null); }}>
                ფილტრების გასუფთავება
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Filtered totals, or what can be done with the ticked orders */}
      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 bg-zinc-50 px-3 py-1.5">
          <span className="mr-1 font-bold">{selected.length} მონიშნულია</span>
          <Button size="sm" onClick={shipSelected} loading={shipping} disabled={toShip.length === 0}
            title={toShip.length === 0 ? "მონიშნულებში დადასტურებული შეკვეთა არ არის" : "კურიერს გადაეცა: დადასტურებული შეკვეთები გადავა „გაგზავნილში“"}>
            გაგზავნილად მონიშვნა{toShip.length > 0 && toShip.length !== selected.length ? ` (${toShip.length})` : ""}
          </Button>
          <Button size="sm" variant="outline" onClick={printPackingList}>შეფუთვის სიის ბეჭდვა</Button>
          {onTheWay.length > 0 && (
            <DelayedSmsButton orderIds={onTheWay.map((o) => o.id)}
              label={`დაგვიანების SMS${onTheWay.length !== selected.length ? ` (${onTheWay.length})` : ""}`} />
          )}
          <Button size="sm" variant="ghost" onClick={() => setRowSelection({})}>მონიშვნის მოხსნა</Button>
          {toShip.length !== selected.length && toShip.length > 0 && (
            <span className="text-caption text-zinc-500">გაგზავნილად მხოლოდ დადასტურებული {toShip.length} გადავა.</span>
          )}
        </div>
      ) : (
        <div className="border-t border-zinc-200 px-3 py-1.5 text-caption text-zinc-500">
          {stats.totalOrders} შეკვეთა · მიტანილი {stats.delivered} · <b className="font-bold text-zinc-700">გაყიდული {stats.units} ერთეული</b>
          {stats.unitsPerOrder != null && ` (საშ. ${stats.unitsPerOrder.toFixed(1)} შეკვეთაზე)`} · შემოსავალი {formatMoney(stats.totalRevenue)} · მოგება {formatMoney(stats.totalProfit)}{margin} · საშუალო შეკვეთა {formatMoney(stats.averageOrderValue)}
        </div>
      )}

      {/* Table: one scroll box, sticky header, sticky first column */}
      {/* Phone: one card per order, with the status and the buttons in reach of a thumb. */}
      <ul className="divide-y divide-zinc-100 border-t border-zinc-200 sm:hidden">
        {table.getRowModel().rows.length === 0 && (
          <li className="px-3 py-6 text-center text-zinc-500">{orders.length === 0 ? "შეკვეთები ჯერ არ არის." : "ამ ფილტრით შეკვეთა არ მოიძებნა."}</li>
        )}
        {table.getRowModel().rows.map(({ original: o, ...row }) => (
          <li key={o.id} className="flex gap-2.5 px-3 py-2.5">
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-zinc-900" aria-label={`მონიშვნა: ${o.customerName}`}
              checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/admin/orders/${o.id}`} className="min-w-0 truncate font-bold">{o.customerName}</Link>
                <OrderStageCell order={o} />
              </div>
              {o.flags.length > 0 && <div className="flex flex-wrap gap-1"><OrderFlagBadges flags={o.flags} /></div>}
              <div className="truncate text-zinc-600">
                {o.productTitle ?? "—"}{o.quantity > 1 && ` × ${o.quantity}`} · <span className="tabular-nums">{formatMoney(o.expectedPrice)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-caption text-zinc-500">
                  <a href={`tel:${o.customerPhone}`} className="tabular-nums text-zinc-700 underline underline-offset-2">{formatPhone(o.customerPhone)}</a>
                  {o.city && ` · ${o.city}`} · {formatDate(o.createdAt, { year: false })}
                </span>
                <span className="flex shrink-0 items-center">
                  <OrderEditButton order={o} />
                  <OrderHistoryButton orderId={o.id} title={o.customerName} />
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <TableBox className="hidden max-h-[70dvh] border-t border-zinc-200 sm:block lg:max-h-none lg:min-h-0 lg:flex-1">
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
                      className={cn(canSort && "cursor-pointer select-none hover:text-zinc-900", sorted && "text-zinc-900",
                        h.column.id === "actions" && "right-0 z-20 border-l border-zinc-200")}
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
                        // Edit and history stay in view however far the table is scrolled sideways.
                        className={cell.column.id === "actions" ? "sticky right-0 z-[5] w-px border-l border-zinc-100 py-0 pr-1.5"
                          : cell.column.id === "select" ? "w-px pr-0" : undefined}>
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
  const ref = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  return (
    <>
      <Button ref={ref} variant="outline" onClick={() => onOpenChange(!open)} aria-expanded={open} className={cn(open && "bg-zinc-100")}>
        {trigger}
      </Button>
      <Floating anchorRef={ref} open={open} onClose={close} align={align}>
        {children}
      </Floating>
    </>
  );
}
