"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { getOrderHistory, type OrderHistoryEntry } from "@/actions/admin/orders-actions";
import { STAGE_COLORS, STAGE_LABELS } from "@/lib/orders/stages";
import {
  ACTOR_LABELS,
  EVENT_KIND_LABELS,
  TRACKED_FIELD_LABELS,
  type TrackedField,
} from "@/lib/orders/history";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Formatted in the browser, so times are in the viewer's timezone.
const when = (iso: string) =>
  new Date(iso).toLocaleString("ka-GE", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

const show = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : typeof v === "boolean" ? (v ? "კი" : "არა") : String(v);

function StagePill({ status }: { status: OrderHistoryEntry["toStatus"] }) {
  if (!status) return null;
  return (
    <span className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold text-white ${STAGE_COLORS[status]}`}>
      {STAGE_LABELS[status]}
    </span>
  );
}

function Entry({ e }: { e: OrderHistoryEntry }) {
  const changes = Object.entries(e.data?.changes ?? {}) as [TrackedField, [unknown, unknown]][];
  const isStage = e.kind === "STAGE_CHANGED" || e.kind === "STAGE_UNDONE";

  return (
    <li className="group relative pl-6 pb-5 last:pb-0">
      <span className="absolute left-[5px] top-2 bottom-0 w-px bg-zinc-200 group-last:hidden" />
      <span className={`absolute left-0 top-1.5 size-3 rounded-full ring-2 ring-white ${
        e.kind === "STAGE_UNDONE" ? "bg-amber-500" : e.toStatus ? STAGE_COLORS[e.toStatus] : "bg-zinc-400"
      }`} />

      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="font-medium">{EVENT_KIND_LABELS[e.kind]}</span>
        {isStage && e.fromStatus && (
          <>
            <StagePill status={e.fromStatus} />
            <span className="text-zinc-400">→</span>
          </>
        )}
        {(isStage || e.kind === "CREATED") && <StagePill status={e.toStatus} />}
      </div>

      <div className="text-xs text-zinc-500 mt-0.5">
        {when(e.createdAt)} · {ACTOR_LABELS[e.actor] ?? e.actor}
        {e.data?.backfilled && " · აღდგენილია ძველი მონაცემებიდან (დრო მიახლოებითია)"}
      </div>

      {e.summary && <p className="text-sm mt-1 whitespace-pre-line">{e.summary}</p>}
      {e.data?.followUpAt && (
        <p className="text-sm mt-1">გადარეკვა: <b>{when(e.data.followUpAt)}</b></p>
      )}

      {changes.length > 0 && (
        <ul className="mt-1 text-xs space-y-0.5">
          {changes.map(([field, [before, after]]) => (
            <li key={field}>
              <span className="text-zinc-500">{TRACKED_FIELD_LABELS[field] ?? field}:</span>{" "}
              <span className="line-through text-zinc-400">{show(before)}</span>{" "}
              → <span className="font-medium">{show(after)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function OrderHistoryButton({ orderId, title }: { orderId: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<OrderHistoryEntry[] | null>(null);
  const [error, setError] = useState("");

  // Loaded on every open, so the timeline is never stale.
  const openDialog = async () => {
    setOpen(true);
    setEntries(null);
    setError("");
    const res = await getOrderHistory(orderId);
    if (res.success) setEntries(res.data);
    else setError(res.error);
  };

  return (
    <>
      <Button size="icon" variant="ghost" className="size-7" title="ისტორია" onClick={openDialog}>
        <History className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>ისტორია{title ? ` — ${title}` : ""}</DialogTitle>
            <DialogDescription>ყველა ცვლილება, ძველიდან ახლისკენ.</DialogDescription>
          </DialogHeader>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!error && entries === null && <p className="text-sm text-zinc-500">იტვირთება...</p>}
          {entries?.length === 0 && <p className="text-sm text-zinc-500">ჩანაწერები არ არის.</p>}
          {entries && entries.length > 0 && (
            <ol className="mt-2">
              {entries.map((e) => <Entry key={e.id} e={e} />)}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
