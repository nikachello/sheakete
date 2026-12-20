import type { SmsMessage } from "@prisma-client";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format-date";
import { DelayedSmsButton } from "./DelayedSmsButton";

export const SMS_KIND_LABELS: Record<SmsMessage["kind"], string> = {
  ORDER_RECEIVED: "შეკვეთა მიღებულია",
  SHIPPED: "გამოგზავნილია",
  DELAYED: "დაგვიანება",
  CUSTOM: "ხელით დაწერილი",
};

export const SMS_STATUS: Record<SmsMessage["status"], { label: string; tone: BadgeTone }> = {
  SENT: { label: "გაიგზავნა", tone: "info" },
  DELIVERED: { label: "მიუვიდა", tone: "success" },
  FAILED: { label: "ვერ გაიგზავნა", tone: "critical" },
  UNDELIVERED: { label: "ვერ მიუვიდა", tone: "warning" },
};

/** The order's SMS: what went out and when, and the "delayed" button while the parcel is on its way. */
export function OrderSmsCard({ orderId, shipped, messages }: { orderId: string; shipped: boolean; messages: SmsMessage[] }) {
  if (!shipped && messages.length === 0) return null;
  return (
    <Card>
      <CardHeaderRow title="SMS" actions={shipped ? <DelayedSmsButton orderIds={[orderId]} /> : undefined} />
      <CardContent className="space-y-2">
        {messages.length === 0 && <p className="text-caption text-zinc-500">ამ შეკვეთაზე SMS ჯერ არ გაგზავნილა.</p>}
        {messages.map((m) => (
          <div key={m.id} className="border-t border-zinc-100 pt-2 first:border-0 first:pt-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <b>{SMS_KIND_LABELS[m.kind]}</b>
              <Badge tone={SMS_STATUS[m.status].tone}>{SMS_STATUS[m.status].label}</Badge>
              <span className="text-caption text-zinc-500">{formatDateTime(m.createdAt)}</span>
            </div>
            <p className="text-caption text-zinc-600">{m.text}</p>
            {m.error && <p className="text-caption text-red-700">{m.error}</p>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
