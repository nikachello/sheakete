"use client";

import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import { Lead } from "@/types/leads";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { toast } from "sonner";
import { cancelLead, markAsNoAnswer, scheduleCallback } from "@/actions/admin/leads-actions";
import { undoOrderStage } from "@/actions/admin/orders-actions";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { OrderFormDialog } from "@/components/admin/orders/OrderFormDialog";
import { OrderHistoryButton } from "@/components/admin/orders/OrderHistoryDialog";
import { STAGE_TONES, STAGE_LABELS } from "@/lib/orders/stages";
import { Field } from "@/components/admin/ui/field";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { CANCEL_REASONS, OTHER_REASON } from "@/lib/orders/cancel-reasons";
import { formatDate, formatDateTime } from "@/lib/format-date";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { callbackPresets } from "@/lib/call-queue";
import type { LeadMark } from "@/lib/order-flags";

const formatWhen = (d: Date) =>
  formatDateTime(d, { year: false });

/** "2 სთ ელოდება" / "3× არ უპასუხა": the hover text says why. */
export function LeadMarkBadges({ marks }: { marks?: readonly LeadMark[] }) {
  if (!marks?.length) return null;
  return (
    <>
      {marks.map((m) => (
        <Badge key={m.kind} tone={m.kind === "waiting" ? "critical" : "warning"} title={m.title} className="font-semibold">{m.label}</Badge>
      ))}
    </>
  );
}

export const StatusBadge = ({ lead }: { lead: Lead }) => {
  const due = lead.status === "CALLBACK" && lead.followUpAt ? new Date(lead.followUpAt) : null;
  const [now] = useState(() => Date.now()); // fixed per render pass; the page refreshes after each action
  const overdue = due != null && due.getTime() <= now;
  return (
    <div className="flex items-center gap-1.5">
      <Badge tone={STAGE_TONES[lead.status]}>{STAGE_LABELS[lead.status]}</Badge>
      <LeadMarkBadges marks={lead.marks} />
      {due && (
        <span className={`text-caption ${overdue ? "text-red-700" : "text-zinc-500"}`}>
          {overdue ? "დროა დარეკვის · " : ""}
          {formatWhen(due)}
        </span>
      )}
    </div>
  );
};

/**
 * After a lead moves: say what happened, offer one-click undo, and reload the
 * list so the row, the tab counts and the stat cards all show the new state.
 */
function useLeadMoved(lead: Lead, next?: string) {
  const router = useRouter();
  return (message: string, undoable = true) => {
    // On the call screen the card moves on to the next lead in the queue.
    if (next) router.replace(next);
    router.refresh();
    toast.success(`${lead.customerName}: ${message}`, undoable ? {
      action: {
        label: "დაბრუნება",
        onClick: async () => {
          const res = await undoOrderStage(lead.id);
          if (res.success) toast.success(`${lead.customerName}: ცვლილება დაბრუნდა`);
          else toast.error(res.error ?? "უკან დაბრუნება ვერ მოხერხდა");
          router.refresh();
        },
      },
    } : undefined);
  };
}

/** Default call-back time: tomorrow at 11:00, as a datetime-local string. */
function defaultCallbackTime() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(11, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A Date as a datetime-local value (local time). */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Mounted with the dialog, so "in 1 hour" counts from the moment it opens. */
function CallbackPresets({ value, onPick }: { value: string; onPick: (v: string) => void }) {
  const [presets] = useState(() => callbackPresets(new Date()).map((p) => ({ label: p.label, value: toLocalInput(p.at) })));
  return (
    <div className="mb-2 flex flex-wrap gap-2">
      {presets.map((p) => (
        <Button key={p.label} type="button" size="sm" variant={value === p.value ? "default" : "outline"} onClick={() => onPick(p.value)}>
          {p.label}
        </Button>
      ))}
    </div>
  );
}

function CallbackDialog({ lead, open, onOpenChange, next }: { lead: Lead; open: boolean; onOpenChange: (v: boolean) => void; next?: string }) {
  const [when, setWhen] = useState(defaultCallbackTime);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const moved = useLeadMoved(lead, next);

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
    moved(`გადარეკვა ${formatWhen(new Date(when))}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>გადარეკვა: {lead.customerName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="როდის დავურეკო?">
            <CallbackPresets value={when} onPick={setWhen} />
            <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <Field label="შენიშვნა (არასავალდებულო)">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="მაგ. სამსახურშია, საღამოს დარეკე" />
          </Field>
          {error && <p className="text-body text-red-700">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>გაუქმება</Button>
          <Button onClick={submit} loading={busy} disabled={!when}>შენახვა</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cancel with a reason, so lost leads can be counted by why they were lost. */
function CancelDialog({ lead, open, onOpenChange, next }: { lead: Lead; open: boolean; onOpenChange: (v: boolean) => void; next?: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const reason = picked === OTHER_REASON ? other.trim() : picked;
  const moved = useLeadMoved(lead, next);

  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    setError("");
    const res = await cancelLead(lead.id, reason);
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "შეცდომა");
      return;
    }
    setPicked(null);
    setOther("");
    onOpenChange(false);
    moved(`ლიდი გაუქმდა (${reason})`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>ლიდის გაუქმება: {lead.customerName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-body text-zinc-700">რატომ უქმდება?</p>
          <div className="flex flex-wrap gap-2">
            {[...CANCEL_REASONS, OTHER_REASON].map((r) => (
              <Button
                key={r}
                type="button"
                size="sm"
                variant={picked === r ? "default" : "outline"}
                onClick={() => setPicked(r)}
              >
                {r}
              </Button>
            ))}
          </div>
          {picked === OTHER_REASON && (
            <Input value={other} onChange={(e) => setOther(e.target.value)} placeholder="მიზეზი" maxLength={200} autoFocus />
          )}
          {error && <p className="text-body text-red-700">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>უკან</Button>
          <Button variant="destructive" onClick={submit} loading={busy} disabled={!reason}>
            ლიდის გაუქმება
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A key hint inside a button. */
function Key({ children }: { children: string }) {
  return <kbd className="ml-1 rounded border border-current/30 px-1 font-sans text-caption font-normal opacity-70">{children}</kbd>;
}

/**
 * Call outcomes for one lead. Also used on the Today screen.
 * On the call screen (`callScreen`) the buttons are large, keys 1–4 press
 * them, and after an outcome the card moves on (`next`).
 */
export function LeadActions({ lead, callScreen = false, next }: { lead: Lead; callScreen?: boolean; next?: string }) {
  const [convertDialogOpen, setConvertDialogOpen] = useState(false);
  const [callbackOpen, setCallbackOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const moved = useLeadMoved(lead, next);
  const size = callScreen ? "lg" : "sm";
  const big = callScreen ? "h-11 px-5" : undefined;

  // Keys 1–4 on the call screen. Not while typing or while any dialog is open.
  const keys = useRef<Record<string, () => void>>({});
  useEffect(() => {
    if (!callScreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const run = keys.current[e.key];
      if (run) { e.preventDefault(); run(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [callScreen]);

  // One click = one action: the busy flag stops a double click logging two tries.
  const run = async (action: () => Promise<{ success: boolean; error?: string }>) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await action();
      if (!res.success) toast.error(res.error ?? "შეცდომა");
    } finally {
      setBusy(false);
    }
  };

  const handleNoAnswer = () => run(async () => {
    const res = await markAsNoAnswer(lead.id);
    // A repeat try keeps the status, so there is no step to go back to.
    if (res.success) moved(lead.status === "NO_ANSWER" ? "კიდევ ერთი უპასუხო ზარი ჩაიწერა" : "არ პასუხობს", lead.status !== "NO_ANSWER");
    return res;
  });

  const open = lead.status !== "CONFIRMED" && lead.status !== "CANCELLED";
  useEffect(() => {
    keys.current = open
      ? { "1": () => setConvertDialogOpen(true), "2": handleNoAnswer, "3": () => setCallbackOpen(true), "4": () => setCancelOpen(true) }
      : {};
  });

  if (lead.status === "CANCELLED" && lead.previousStatus) {
    return (
      <Button size="sm" variant="outline" loading={busy} title="ლიდი ისევ დასარეკ სიაში დაბრუნდება"
        onClick={() => run(async () => {
          const res = await undoOrderStage(lead.id);
          if (res.success) { toast.success(`${lead.customerName}: ლიდი აღდგა`); router.refresh(); }
          return res;
        })}>
        აღდგენა
      </Button>
    );
  }

  if (lead.status === "CONFIRMED" || lead.status === "CANCELLED") {
    return <span className="text-zinc-400">—</span>;
  }

  return (
    <div className={callScreen ? "flex flex-wrap items-center gap-2" : "flex flex-wrap items-center gap-1.5 sm:flex-nowrap"}>
      <Button size={size} className={big} onClick={() => setConvertDialogOpen(true)}>
        დადასტურება{callScreen && <Key>1</Key>}
      </Button>

      {/* On a NO_ANSWER lead this records another unanswered try. */}
      <Button size={size} className={big} variant="outline" onClick={handleNoAnswer} disabled={busy}>
        {lead.status === "NO_ANSWER" ? "ისევ არ პასუხობს" : "არ პასუხობს"}{callScreen && <Key>2</Key>}
      </Button>

      <Button size={size} className={big} variant="outline" onClick={() => setCallbackOpen(true)}>
        გადარეკვა{callScreen && <Key>3</Key>}
      </Button>

      {callScreen ? (
        <Button size={size} variant="outline" className={cn(big, "text-red-700 hover:text-red-800")} onClick={() => setCancelOpen(true)}>
          გაუქმება<Key>4</Key>
        </Button>
      ) : (
        <Button size="icon-sm" variant="ghost" className="text-zinc-500 hover:text-red-700" onClick={() => setCancelOpen(true)} aria-label="ლიდის გაუქმება" title="ლიდის გაუქმება">
          <X />
        </Button>
      )}

      <CallbackDialog lead={lead} open={callbackOpen} onOpenChange={setCallbackOpen} next={next} />
      <CancelDialog lead={lead} open={cancelOpen} onOpenChange={setCancelOpen} next={next} />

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
        <Link href={`/admin/orders/${row.original.id}`} className="font-bold hover:underline" title="განაცხადის გვერდი">{row.getValue("customerName")}</Link>
        {row.original.blocked && <Badge tone="critical">შავი სია</Badge>}
        <OrderHistoryButton orderId={row.original.id} title={row.original.customerName} />
      </div>
    ),
  },
  {
    accessorKey: "customerPhone",
    header: "ტელეფონი",
    cell: ({ row }) => (
      <a
        href={`tel:${row.getValue("customerPhone")}`}
        className="whitespace-nowrap hover:underline"
      >
        {formatPhone(row.original.customerPhone)}
      </a>
    ),
  },
  // Status and the call buttons come right after the phone: callers act on them first.
  {
    accessorKey: "status",
    header: "სტატუსი",
    cell: ({ row }) => <StatusBadge lead={row.original} />,
  },
  {
    id: "actions",
    header: "ქმედებები",
    cell: ({ row }) => <LeadActions lead={row.original} />,
  },
  {
    accessorKey: "productTitle",
    header: "პროდუქტი",
    cell: ({ row }) => {
      const title = row.getValue("productTitle") as string | null;
      return title ? (
        <span className="block max-w-[220px] truncate" title={title}>{title}</span>
      ) : (
        <span className="text-zinc-400">—</span>
      );
    },
  },
  {
    accessorKey: "expectedPrice",
    header: "ფასი",
    meta: { numeric: true },
    cell: ({ row }) => {
      const price = row.getValue("expectedPrice") as number | null;
      return price ? formatMoney(price) : <span className="text-zinc-400">—</span>;
    },
  },
  {
    accessorKey: "city",
    header: "ქალაქი",
    cell: ({ row }) => {
      const city = row.getValue("city") as string | null;
      return city || <span className="text-zinc-400">—</span>;
    },
  },
  {
    accessorKey: "createdAt",
    header: "თარიღი",
    cell: ({ row }) => {
      const date = new Date(row.getValue("createdAt"));
      return (
        <span className="text-zinc-600">{formatDate(date)}</span>
      );
    },
  },
];
