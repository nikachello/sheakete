"use client";

import Link from "next/link";
import { formatPhone } from "@/lib/phone";
import { createColumnHelper, ColumnDef, FilterFn } from "@tanstack/react-table";
import { OrderStageCell } from "./OrderStageCell";
import { OrderHistoryButton } from "../OrderHistoryDialog";
import { OrderEditButton } from "../OrderEditDialog";
import { Order, OrderStatus, PaymentStatus } from "@prisma-client";
import { formatMoney } from "@/lib/money";
import { orderCode } from "@/lib/order-code";
import { PAYMENT_LABELS } from "@/lib/orders/payment-labels";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { formatDate, formatDateTime } from "@/lib/format-date";
import type { OrderFlag, OrderFlagKind } from "@/lib/order-flags";

export type EnrichedOrder = Order & {
  profit: number;
  revenue: number;
  /** What needs attention on this order (empty = nothing). */
  flags: OrderFlag[];
};

const FLAG_TONES: Record<OrderFlagKind, BadgeTone> = {
  toShip: "warning",
  late: "critical",
  unpaid: "attention",
};

/** Small coloured labels for what needs attention; the hover text says why. */
export function OrderFlagBadges({ flags }: { flags: readonly OrderFlag[] }) {
  if (flags.length === 0) return null;
  return (
    <>
      {flags.map((f) => (
        <Badge key={f.kind} tone={FLAG_TONES[f.kind]} title={f.title} className="font-semibold">{f.label}</Badge>
      ))}
    </>
  );
}

/** Per-column display hints read by the table. */
export type ColumnMeta = {
  /** Right-aligned, tabular figures. */
  numeric?: boolean;
  /** Full header text for the tooltip when the header is shortened. */
  title?: string;
  /** Stays visible when scrolling sideways. */
  sticky?: boolean;
};

const columnHelper = createColumnHelper<EnrichedOrder>();

const dateRangeFilter: FilterFn<EnrichedOrder> = (row, columnId, filterValue) => {
  const date = new Date(row.getValue(columnId));
  const [start, end] = filterValue as [Date | undefined, Date | undefined];
  if (!start && !end) return true;
  if (start && !end) return date >= start;
  if (!start && end) return date <= end;
  return date >= start! && date <= end!;
};

const empty = <span className="text-zinc-400">—</span>;
const moneyOrEmpty = (v: number | null | undefined, show = (n: number) => n !== 0) =>
  v != null && show(v) ? formatMoney(v) : empty;

const dateTime = (d: Date | string) => formatDateTime(d);

/** Refused or cancelled orders were never paid: nothing is waiting to be collected. */
const NOTHING_TO_COLLECT: readonly OrderStatus[] = ["REFUSED", "CANCELLED"];

const PAYMENT_TONES: Record<PaymentStatus, BadgeTone> = {
  AWAITING_COLLECTION: "warning",
  COLLECTED: "success",
  REFUNDED: "critical",
  SETTLED: "info",
};

const PaymentStatusBadge = ({ status, orderStatus }: { status: PaymentStatus; orderStatus: OrderStatus }) => {
  const none = status === "AWAITING_COLLECTION" && NOTHING_TO_COLLECT.includes(orderStatus);
  return <Badge tone={none ? "neutral" : PAYMENT_TONES[status]}>{none ? "ასაღები არაა" : PAYMENT_LABELS[status]}</Badge>;
};

export const orderColumnsEnhanced = [
  // Tick orders to ship them together or print their packing list.
  columnHelper.display({
    id: "select",
    header: ({ table }) => (
      <input
        type="checkbox"
        className="size-4 align-middle accent-zinc-900"
        aria-label="ამ გვერდის ყველა შეკვეთის მონიშვნა"
        checked={table.getIsAllPageRowsSelected()}
        ref={(el) => { if (el) el.indeterminate = table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected(); }}
        onChange={table.getToggleAllPageRowsSelectedHandler()}
      />
    ),
    cell: ({ row }) => (
      <input
        type="checkbox"
        className="size-4 align-middle accent-zinc-900"
        aria-label={`მონიშვნა: ${row.original.customerName}`}
        checked={row.getIsSelected()}
        onChange={row.getToggleSelectedHandler()}
      />
    ),
    enableSorting: false,
    enableHiding: false,
  }),
  columnHelper.accessor("customerName", {
    header: "მომხმარებელი",
    cell: (info) => (
      <>
        <Link href={`/admin/orders/${info.row.original.id}`} className="font-bold hover:underline" title="შეკვეთის გვერდი">{info.getValue()}</Link>
        <span className="ml-1.5 font-mono text-caption text-zinc-500" title="შეკვეთის ნომერი">{orderCode(info.row.original.id)}</span>
      </>
    ),
    meta: { sticky: true } satisfies ColumnMeta,
    enableHiding: false,
  }),
  columnHelper.accessor("customerPhone", {
    header: "ტელეფონი",
    cell: (info) => (
      <a href={`tel:${info.getValue()}`} className="whitespace-nowrap hover:underline">
        {formatPhone(info.getValue())}
      </a>
    ),
    enableSorting: false,
  }),
  columnHelper.accessor("productTitle", {
    header: "პროდუქტი",
    cell: (info) => {
      const v = info.getValue();
      return v ? <span className="block max-w-[220px] truncate" title={v}>{v}</span> : empty;
    },
  }),
  columnHelper.accessor("quantity", {
    header: "რაოდ.",
    cell: (info) => info.getValue(),
    meta: { numeric: true, title: "რაოდენობა" } satisfies ColumnMeta,
  }),
  columnHelper.accessor("city", {
    header: "ქალაქი",
    cell: (info) => info.getValue() || empty,
    enableColumnFilter: true,
  }),
  columnHelper.accessor("address", {
    header: "მისამართი",
    cell: (info) => {
      const v = info.getValue();
      return v ? <span className="block max-w-[240px] truncate text-zinc-600" title={v}>{v}</span> : empty;
    },
    enableSorting: false,
  }),
  columnHelper.accessor("status", {
    header: "სტატუსი",
    cell: ({ row }) => (
      <span className="inline-flex items-center gap-1">
        <OrderStageCell order={row.original} />
        <OrderFlagBadges flags={row.original.flags} />
      </span>
    ),
    enableColumnFilter: true,
  }),
  // Kept for the "ყურადღება" view; never shown (the flags sit next to the status).
  columnHelper.accessor((o) => o.flags.length, {
    id: "flags",
    header: "ყურადღება",
    filterFn: (row, _id, wanted) => !wanted || row.original.flags.length > 0,
    enableHiding: false,
  }),
  columnHelper.accessor("paymentStatus", {
    header: "გადახდა",
    cell: (info) => <PaymentStatusBadge status={info.getValue()} orderStatus={info.row.original.status} />,
    enableColumnFilter: true,
  }),
  // Kept for the type filter; never shown (the stage already says lead or order).
  columnHelper.accessor("type", {
    header: "ტიპი",
    cell: (info) => (info.getValue() === "ORDER" ? "შეკვეთა" : "ლიდი"),
    enableColumnFilter: true,
    enableHiding: false,
  }),
  columnHelper.accessor("expectedPrice", {
    header: "ფასი",
    cell: (info) => formatMoney(info.getValue()),
    meta: { numeric: true, title: "მოსალოდნელი ფასი" } satisfies ColumnMeta,
  }),
  columnHelper.accessor("profit", {
    header: "მოგება",
    cell: (info) => {
      const profit = info.getValue();
      const row = info.row.original;
      // Not delivered and not back yet: nothing earned or lost so far.
      if (!["DELIVERED", "REFUSED", "RETURNED"].includes(row.status)) return empty;
      const margin = row.revenue > 0 ? ` · მარჟა ${((profit / row.revenue) * 100).toFixed(1)}%` : "";
      return (
        <span className={profit < 0 ? "text-red-700" : undefined} title={`${formatMoney(profit)}${margin}`}>
          {formatMoney(profit)}
        </span>
      );
    },
    sortingFn: "basic",
    meta: { numeric: true } satisfies ColumnMeta,
  }),
  columnHelper.accessor("revenue", {
    header: "შემოსავალი",
    cell: (info) => moneyOrEmpty(info.getValue()),
    meta: { numeric: true } satisfies ColumnMeta,
  }),
  columnHelper.accessor("productCost", {
    header: "თვითღირ.",
    cell: (info) => moneyOrEmpty(info.getValue()),
    meta: { numeric: true, title: "პროდუქტის თვითღირებულება (1 ერთეული)" } satisfies ColumnMeta,
  }),
  columnHelper.accessor("shippingFee", {
    header: "მიწოდება",
    cell: (info) => moneyOrEmpty(info.getValue()),
    meta: { numeric: true } satisfies ColumnMeta,
  }),
  columnHelper.accessor("cashCollected", {
    header: "შეგროვდა",
    cell: (info) => moneyOrEmpty(info.getValue()),
    meta: { numeric: true, title: "შეგროვებული თანხა" } satisfies ColumnMeta,
  }),
  columnHelper.accessor("actualPaidPrice", {
    header: "ჩაირიცხა",
    cell: (info) => moneyOrEmpty(info.getValue()),
    meta: { numeric: true, title: "რეალური ფასი (კურიერის ჩარიცხვა)" } satisfies ColumnMeta,
  }),
  columnHelper.accessor("additionalCosts", {
    header: "დამატ. ხარჯი",
    cell: (info) => moneyOrEmpty(info.getValue(), (n) => n > 0),
    meta: { numeric: true, title: "დამატებითი ხარჯები" } satisfies ColumnMeta,
  }),
  columnHelper.accessor("notes", {
    header: "შენიშვნა",
    cell: (info) => {
      const notes = info.getValue();
      return notes ? <span className="block max-w-[220px] truncate text-zinc-600" title={notes}>{notes}</span> : empty;
    },
    enableSorting: false,
  }),
  columnHelper.accessor("createdAt", {
    header: "თარიღი",
    cell: (info) => <span className="text-zinc-600">{dateTime(info.getValue())}</span>,
    filterFn: dateRangeFilter,
    enableColumnFilter: true,
    sortingFn: "datetime",
  }),
  columnHelper.accessor("returnedAt", {
    header: "დაბრუნდა",
    cell: (info) => {
      const date = info.getValue();
      return date ? formatDate(date as Date | string) : empty;
    },
    filterFn: dateRangeFilter,
    meta: { title: "დაბრუნების თარიღი" } satisfies ColumnMeta,
  }),
  columnHelper.accessor("id", {
    header: "ID",
    cell: (info) => (
      <span className="font-mono text-caption text-zinc-500" title={info.getValue()}>
        {info.getValue().slice(0, 8)}
      </span>
    ),
    enableSorting: false,
  }),
  columnHelper.accessor("remittanceId", {
    header: "ჩარიცხვა",
    cell: (info) => {
      const id = info.getValue();
      return id ? <span className="font-mono text-caption text-zinc-500" title={id}>{id.slice(0, 8)}</span> : empty;
    },
    enableSorting: false,
    meta: { title: "კურიერის ჩარიცხვის ჩანაწერი" } satisfies ColumnMeta,
  }),
  columnHelper.display({
    id: "actions",
    header: "",
    cell: ({ row }) => (
      <div className="flex items-center justify-end gap-0.5">
        <OrderEditButton order={row.original} />
        <OrderHistoryButton orderId={row.original.id} title={row.original.customerName} />
      </div>
    ),
    enableSorting: false,
    enableHiding: false,
  }),
] as ColumnDef<EnrichedOrder, unknown>[];

/** Hidden as well on screens narrower than 1500px, so status and the buttons fit without scrolling sideways. */
export const NARROW_HIDDEN_COLUMNS: Record<string, boolean> = { quantity: false, paymentStatus: false, profit: false };

/** Columns hidden until switched on in the column picker. */
export const DEFAULT_HIDDEN_COLUMNS: Record<string, boolean> = {
  type: false,
  address: false,
  revenue: false,
  productCost: false,
  shippingFee: false,
  cashCollected: false,
  actualPaidPrice: false,
  additionalCosts: false,
  notes: false,
  returnedAt: false,
  id: false,
  remittanceId: false,
  flags: false,
};
