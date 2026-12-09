"use client";

import { ColumnDef } from "@tanstack/react-table";
import { Lead } from "@/types/leads";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, X, Phone, CalendarClock } from "lucide-react";
import { cancelLead, markAsNoAnswer, scheduleCallback } from "@/actions/admin/leads-actions";
import { useState } from "react";
import { OrderFormDialog } from "@/components/admin/orders/OrderFormDialog";
import { OrderHistoryButton } from "@/components/admin/orders/OrderHistoryDialog";
import { STAGE_COLORS, STAGE_LABELS } from "@/lib/orders/stages";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const formatWhen = (d: Date) =>
  d.toLocaleString("ka-GE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const StatusBadge = ({ lead }: { lead: Lead }) => {
  const due = lead.status === "CALLBACK" && lead.followUpAt ? new Date(lead.followUpAt) : null;
  const [now] = useState(() => Date.now()); // fixed per render pass; the page refreshes after each action
  const overdue = due != null && due.getTime() <= now;
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge className={`${STAGE_COLORS[lead.status]} text-white`}>{STAGE_LABELS[lead.status]}</Badge>
      {due && (
        <span className={`text-xs ${overdue ? "text-red-600 font-semibold" : "text-muted-foreground"}`}>
          {overdue ? "დროა დარეკვის · " : ""}
          {formatWhen(due)}
        </span>
      )}
    </div>
  );
};

/** Default call-back time: tomorrow at 11:00, as a datetime-local string. */
function defaultCallbackTime() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(11, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function CallbackDialog({ lead, open, onOpenChange }: { lead: Lead; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [when, setWhen] = useState(defaultCallbackTime);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError("");
    // datetime-local is local time; new Date() turns it into the right instant.
    const res = await scheduleCallback(lead.id, new Date(when), note || undefined);
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "შეცდომა");
      return;
    }
    setNote("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>გადარეკვა — {lead.customerName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>როდის დავურეკო?</Label>
            <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </div>
          <div>
            <Label>შენიშვნა (არასავალდებულო)</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="მაგ. სამსახურშია, საღამოს დარეკე" />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={busy || !when}>
            {busy ? "..." : "შენახვა"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Call outcomes for one lead. Also used on the Today screen. */
export function LeadActions({ lead }: { lead: Lead }) {
  const [convertDialogOpen, setConvertDialogOpen] = useState(false);
  const [callbackOpen, setCallbackOpen] = useState(false);

  const [busy, setBusy] = useState(false);

  // One click = one action: the busy flag stops a double click logging two tries.
  const run = async (action: () => Promise<{ success: boolean; error?: string }>) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await action();
      if (!res.success) alert(res.error ?? "შეცდომა");
    } finally {
      setBusy(false);
    }
  };

  const handleNoAnswer = () => run(() => markAsNoAnswer(lead.id));

  const handleCancel = () => {
    if (confirm("დარწმუნებული ხართ რომ გსურთ ლიდის გაუქმება?")) {
      return run(() => cancelLead(lead.id));
    }
  };

  if (lead.status === "CONFIRMED" || lead.status === "CANCELLED") {
    return <span className="text-sm text-muted-foreground">-</span>;
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="default"
        className="bg-green-600 hover:bg-green-700"
        onClick={() => setConvertDialogOpen(true)}
      >
        <Check className="w-4 h-4 mr-1" />
        დადასტურება
      </Button>

      {/* On a NO_ANSWER lead this records another unanswered try. */}
      <Button size="sm" variant="outline" onClick={handleNoAnswer}>
        <Phone className="w-4 h-4 mr-1" />
        {lead.status === "NO_ANSWER" ? "ისევ არ პასუხობს" : "არ პასუხობს"}
      </Button>

      <Button size="sm" variant="outline" onClick={() => setCallbackOpen(true)}>
        <CalendarClock className="w-4 h-4 mr-1" />
        გადარეკვა
      </Button>

      <Button size="sm" variant="destructive" onClick={handleCancel}>
        <X className="w-4 h-4" />
      </Button>

      <CallbackDialog lead={lead} open={callbackOpen} onOpenChange={setCallbackOpen} />

      <OrderFormDialog
        open={convertDialogOpen}
        onOpenChange={setConvertDialogOpen}
        mode="convert"
        leadId={lead.id}
        defaultValues={{
          customerName: lead.customerName,
          customerPhone: lead.customerPhone,
          city: lead.city || undefined,
          address: lead.address || undefined,
          productId: lead.productId || undefined,
          productTitle: lead.productTitle || undefined,
          expectedPrice: lead.expectedPrice || undefined,
          quantity: lead.quantity,
          comboDetails: lead.comboDetails || undefined,
          notes: lead.notes || undefined,
        }}
      />
    </div>
  );
}

export const leadColumns: ColumnDef<Lead>[] = [
  {
    accessorKey: "customerName",
    header: "მომხმარებელი",
    cell: ({ row }) => (
      <div className="flex items-center gap-1">
        <OrderHistoryButton orderId={row.original.id} title={row.original.customerName} />
        <span className="font-medium">{row.getValue("customerName")}</span>
      </div>
    ),
  },
  {
    accessorKey: "customerPhone",
    header: "ტელეფონი",
    cell: ({ row }) => (
      <a
        href={`tel:${row.getValue("customerPhone")}`}
        className="text-blue-600 hover:underline"
      >
        {row.getValue("customerPhone")}
      </a>
    ),
  },
  {
    accessorKey: "productTitle",
    header: "პროდუქტი",
    cell: ({ row }) => {
      const title = row.getValue("productTitle") as string | null;
      return title ? (
        <span className="text-sm">{title}</span>
      ) : (
        <span className="text-sm text-muted-foreground">-</span>
      );
    },
  },
  {
    accessorKey: "expectedPrice",
    header: "ფასი",
    cell: ({ row }) => {
      const price = row.getValue("expectedPrice") as number | null;
      return price ? (
        <span className="font-medium">{price} ₾</span>
      ) : (
        <span className="text-sm text-muted-foreground">-</span>
      );
    },
  },
  {
    accessorKey: "city",
    header: "ქალაქი",
    cell: ({ row }) => {
      const city = row.getValue("city") as string | null;
      return city || <span className="text-sm text-muted-foreground">-</span>;
    },
  },
  {
    accessorKey: "status",
    header: "სტატუსი",
    cell: ({ row }) => <StatusBadge lead={row.original} />,
  },
  {
    accessorKey: "createdAt",
    header: "თარიღი",
    cell: ({ row }) => {
      const date = new Date(row.getValue("createdAt"));
      return (
        <span className="text-sm text-muted-foreground">
          {date.toLocaleDateString("ka-GE")}
        </span>
      );
    },
  },
  {
    id: "actions",
    header: "ქმედებები",
    cell: ({ row }) => <LeadActions lead={row.original} />,
  },
];
