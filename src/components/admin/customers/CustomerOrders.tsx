import Link from "next/link";
import type { Customer } from "@/services/customers/customer.service";
import { STANDING_LABELS, type CustomerStanding } from "@/lib/customers";
import { Badge } from "@/components/ui/badge";
import { StageBadge } from "@/components/admin/orders/table/OrderStageCell";
import { orderCode } from "@/lib/order-code";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/format-date";

const TONES: Record<CustomerStanding, "neutral" | "success" | "warning" | "critical"> = {
  new: "neutral", good: "success", mixed: "warning", risky: "critical",
};

export function StandingBadge({ standing }: { standing: CustomerStanding }) {
  return <Badge tone={TONES[standing]}>{STANDING_LABELS[standing]}</Badge>;
}

/** "2 მიტანილი · 1 უარი · 123.00 ₾": what the number has done so far, in one line. */
export function customerLine(s: Customer["summary"]): string {
  const parts = [
    s.delivered > 0 && `${s.delivered} მიტანილი`,
    s.failed > 0 && `${s.failed} უკან მოვიდა`,
    s.cancelled > 0 && `${s.cancelled} გაუქმდა`,
    s.open > 0 && `${s.open} მიმდინარე`,
    s.spent > 0 && `გადაიხადა ${formatMoney(s.spent)}`,
  ].filter(Boolean);
  return parts.join(" · ");
}

/** The orders of one customer as rows that open the order. `currentId` marks the order being looked at. */
export function CustomerOrders({ orders, currentId }: { orders: Customer["orders"]; currentId?: string }) {
  return (
    <ul className="divide-y divide-zinc-100">
      {orders.map((o) => (
        <li key={o.id}>
          <Link
            href={`/admin/orders/${o.id}`}
            aria-current={o.id === currentId ? "page" : undefined}
            className="flex min-h-11 items-center justify-between gap-3 px-4 py-1.5 hover:bg-zinc-50 focus-visible:bg-zinc-50 focus-visible:outline-none aria-[current=page]:bg-zinc-50"
          >
            <span className="min-w-0">
              <span className="block truncate">
                {o.productTitle ?? "პროდუქტი მითითებული არ არის"}{o.quantity > 1 && ` × ${o.quantity}`}
              </span>
              <span className="block text-caption text-zinc-500">
                <span className="font-mono">{orderCode(o.id)}</span> · {formatDate(o.createdAt)} · {formatMoney(o.expectedPrice)}
                {o.id === currentId && " · ეს შეკვეთა"}
              </span>
            </span>
            <StageBadge order={o} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
