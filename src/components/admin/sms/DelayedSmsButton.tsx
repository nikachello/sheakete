"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquareWarning } from "lucide-react";
import { toast } from "sonner";
import { sendDelayedSmsAction } from "@/actions/admin/sms-actions";
import { useConfirm } from "@/components/admin/ui/confirm";
import { Button } from "@/components/ui/button";
import { delayedSms } from "@/lib/sms";

/**
 * Asks, then sends the "delayed" apology to the given shipped orders.
 * Used on the order page (one order) and in the orders table (the ticked shipped ones).
 */
export function DelayedSmsButton({ orderIds, label = "დაგვიანების SMS", size = "sm", variant = "outline" }: {
  orderIds: string[];
  label?: string;
  size?: "sm" | "default";
  variant?: "outline" | "default";
}) {
  const confirm = useConfirm();
  const router = useRouter();
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (sending || orderIds.length === 0) return;
    const ok = await confirm({
      title: orderIds.length === 1 ? "გავუგზავნოთ დაგვიანების SMS?" : `გავუგზავნოთ დაგვიანების SMS ${orderIds.length} მყიდველს?`,
      description: <>მყიდველი მიიღებს: <q>{delayedSms()}</q></>,
      confirmLabel: "გაგზავნა",
      destructive: false,
    });
    if (!ok) return;
    setSending(true);
    try {
      const res = await sendDelayedSmsAction(orderIds);
      if (!res.success) return void toast.error(res.error);
      if (res.sent > 0) toast.success(res.sent === 1 ? "SMS გაიგზავნა" : `${res.sent} SMS გაიგზავნა`);
      if (res.failed > 0) toast.error(`${res.failed} SMS ვერ გაიგზავნა: ${res.error}`);
      if (res.sent === 0 && res.failed === 0) toast.error("მონიშნულებში გაგზავნილი შეკვეთა აღარ არის");
      router.refresh();
    } finally {
      setSending(false);
    }
  };

  return (
    <Button size={size} variant={variant} onClick={send} loading={sending} disabled={orderIds.length === 0}
      title="ბოდიშის SMS მყიდველს, როცა კურიერი აგვიანებს">
      <MessageSquareWarning />{label}
    </Button>
  );
}
