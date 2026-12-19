"use client";

import { useState } from "react";
import { ArrowRight, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getOrderHistory, type OrderHistoryEntry } from "@/actions/admin/orders-actions";
import { STAGE_COLORS, STAGE_LABELS, STAGE_TONES } from "@/lib/orders/stages";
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
    <Badge tone={STAGE_TONES[status]}>{STAGE_LABELS[status]}</Badge>
  );
}

function Entry({ e }: { e: OrderHistoryEntry }) {
  const changes = Object.entries(e.data?.changes ?? {}) as [TrackedField, [unknown, unknown]][];
  const isStage = e.kind === "STAGE_CHANGED" || e.kind === "STAGE_UNDONE";

  return (
    <li className="group relative pb-4 pl-5 last:pb-0">
      <span className="absolute bottom-0 left-[3px] top-2.5 w-px bg-zinc-200 group-last:hidden" />
      <span className={`absolute left-0 top-1.5 size-2 rounded-full ${
        e.kind === "STAGE_UNDONE" ? "bg-amber-500" : e.toStatus ? STAGE_COLORS[e.toStatus] : "bg-zinc-400"
      }`} />

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-bold">{EVENT_KIND_LABELS[e.kind]}</span>
        {isStage && e.fromStatus && (
          <>
            <StagePill status={e.fromStatus} />
            <ArrowRight className="size-3 text-zinc-400" aria-label="შეიცვალა" />
          </>
        )}
        {(isStage || e.kind === "CREATED") && <StagePill status={e.toStatus} />}
      </div>

      <div className="mt-0.5 text-caption text-zinc-500">
        {when(e.createdAt)} · {ACTOR_LABELS[e.actor] ?? e.actor}
        {e.data?.backfilled && " · აღდგენილია ძველი მონაცემებიდან (დრო მიახლოებითია)"}
      </div>

      {e.summary && <p className="mt-1 whitespace-pre-line">{e.summary}</p>}
      {e.data?.followUpAt && (
        <p className="mt-1">გადარეკვა: <b>{when(e.data.followUpAt)}</b></p>
      )}

      {changes.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-caption">
          {changes.map(([field, [before, after]]) => (
            <li key={field}>
              <span className="text-zinc-500">{TRACKED_FIELD_LABELS[field] ?? field}:</span>{" "}
              <span className="text-zinc-400 line-through">{show(before)}</span>
              <ArrowRight className="mx-1 inline size-3 text-zinc-400" aria-label="შეიცვალა" />
              <span className="font-bold">{show(after)}</span>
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
      <Button size="icon-sm" variant="ghost" className="text-zinc-500" title="ისტორია" aria-label="ისტორია" onClick={openDialog}>
        <History />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>ისტორია{title ? `: ${title}` : ""}</DialogTitle>
            <DialogDescription>ყველა ცვლილება, ძველიდან ახლისკენ.</DialogDescription>
          </DialogHeader>
          {error && <p className="text-red-700">{error}</p>}
          {!error && entries === null && (
            <div className="space-y-2" aria-label="იტვირთება">
              {[0, 1, 2].map((i) => <div key={i} className="h-4 rounded bg-zinc-100" />)}
            </div>
          )}
          {entries?.length === 0 && <p className="text-zinc-500">ჩანაწერები არ არის.</p>}
          {entries && entries.length > 0 && (
            <ol>
              {entries.map((e) => <Entry key={e.id} e={e} />)}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
