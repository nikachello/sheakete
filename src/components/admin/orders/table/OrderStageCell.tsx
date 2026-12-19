"use client";

import { useState } from "react";
import type { Order, OrderStatus } from "@prisma-client";
import { changeOrderStage, undoOrderStage } from "@/actions/admin/orders-actions";
import { NEXT_STAGES, STAGE_COLORS, STAGE_LABELS, STAGE_TONES } from "@/lib/orders/stages";
import { ChevronDown, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Field, NativeSelect } from "@/components/admin/ui/field";
import { REFUSAL_REASONS } from "@/lib/orders/refusal-reasons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";

type StageOrder = Pick<
  Order,
  | "id" | "status" | "previousStatus" | "quantity" | "deliveredQuantity"
  | "expectedPrice" | "cashCollected" | "shippingFee" | "remittanceId"
>;

const money = formatMoney;
const OTHER = "__other";

export function StageBadge({ order, control = false }: { order: Pick<Order, "status" | "quantity" | "deliveredQuantity">; control?: boolean }) {
  const partial = order.status === "DELIVERED" && order.deliveredQuantity != null;
  return (
    <Badge tone={STAGE_TONES[order.status]} className={control ? "transition-[filter] duration-100 group-hover/stage:brightness-95" : undefined}>
      {STAGE_LABELS[order.status]}
      {partial && ` (${order.deliveredQuantity}/${order.quantity})`}
      {control && <ChevronDown className="size-3 opacity-70" />}
    </Badge>
  );
}

export function OrderStageCell({ order }: { order: StageOrder }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<OrderStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Inputs for stages that need them
  const [kept, setKept] = useState(String(order.quantity));
  const [cash, setCash] = useState(String(order.expectedPrice));
  const [fee, setFee] = useState(String(order.shippingFee));
  const [reason, setReason] = useState("");

  const options = NEXT_STAGES[order.status].filter((s) => s !== order.status);
  const canUndo = !!order.previousStatus && !order.remittanceId;
  if (!options.length && !canUndo) return <StageBadge order={order} />;

  const reset = () => {
    setTarget(null);
    setError("");
    setKept(String(order.quantity));
    setCash(String(order.expectedPrice));
    setFee(String(order.shippingFee));
    setReason("");
  };

  const run = async (action: () => Promise<{ success: boolean; error?: string }>) => {
    setBusy(true);
    setError("");
    try {
      const res = await action();
      if (!res.success) {
        setError(res.error ?? "შეცდომა");
        return;
      }
      setOpen(false);
      reset();
    } catch {
      setError("დაფიქსირდა შეცდომა. სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  const keptNumber = parseInt(kept, 10);
  const partial = target === "DELIVERED" && keptNumber > 0 && keptNumber < order.quantity;

  const submit = () => {
    if (!target) return;
    switch (target) {
      case "DELIVERED":
        return run(() => changeOrderStage(order.id, {
          to: "DELIVERED",
          deliveredQuantity: keptNumber,
          cashCollected: parseFloat(cash),
        }));
      case "REFUSED":
        return run(() => changeOrderStage(order.id, { to: "REFUSED", returnFee: parseFloat(fee) || 0, reason: reason.trim() || undefined }));
      case "RETURNED":
        return run(() => changeOrderStage(order.id, { to: "RETURNED", returnFee: parseFloat(fee) || 0, reason: reason.trim() || undefined }));
      case "CANCELLED":
        return run(() => changeOrderStage(order.id, { to: "CANCELLED", reason: reason || undefined }));
      default:
        return run(() => changeOrderStage(order.id, { to: target }));
    }
  };

  const onKeptChange = (value: string) => {
    setKept(value);
    const n = parseInt(value, 10);
    // Suggest a proportional amount; the person corrects it to what was actually paid.
    if (n > 0 && n <= order.quantity) {
      setCash(((order.expectedPrice * n) / order.quantity).toFixed(2));
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="სტატუსის შეცვლა"
        aria-label={`სტატუსი: ${STAGE_LABELS[order.status]}. შეცვლა`}
        className="group/stage cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20"
      >
        <StageBadge order={order} control />
      </button>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>სტატუსის შეცვლა</DialogTitle>
            <DialogDescription>
              ახლა: {STAGE_LABELS[order.status]}
            </DialogDescription>
          </DialogHeader>

          {!target && (
            <div className="-mx-1 flex flex-col">
              {options.map((s) => (
                <button key={s} type="button" onClick={() => setTarget(s)}
                  className="flex h-8 items-center gap-2 rounded-lg px-2 text-left text-body hover:bg-zinc-100">
                  <span className={`size-2 rounded-full ${STAGE_COLORS[s]}`} />
                  {STAGE_LABELS[s]}
                </button>
              ))}
              {canUndo && (
                <button
                  type="button"
                  className="mt-1 flex h-8 items-center gap-2 rounded-lg border-t border-zinc-100 px-2 text-left text-body text-zinc-600 hover:bg-zinc-100 disabled:opacity-50"
                  disabled={busy}
                  onClick={() => run(() => undoOrderStage(order.id))}
                >
                  <Undo2 className="size-3.5" />
                  უკან დაბრუნება: {STAGE_LABELS[order.previousStatus!]}
                </button>
              )}
              {order.previousStatus && order.remittanceId && (
                <p className="px-2 pt-1 text-caption text-zinc-500">
                  უკან დაბრუნება შეუძლებელია — შეკვეთა უკვე შედის კურიერის ჩარიცხვაში.
                </p>
              )}
            </div>
          )}

          {target === "DELIVERED" && (
            <div className="space-y-3">
              <Field label={`რამდენი ერთეული დაიტოვა მომხმარებელმა? (სულ ${order.quantity})`}>
                <Input type="number" min={1} max={order.quantity} value={kept} onChange={(e) => onKeptChange(e.target.value)} />
              </Field>
              <Field label="რეალურად გადახდილი თანხა, ₾">
                <Input type="number" step="0.01" min={0} value={cash} onChange={(e) => setCash(e.target.value)} className="text-right tabular-nums" />
              </Field>
              {partial && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-body text-amber-900">
                  ნაწილობრივი მიტანა: {order.quantity - keptNumber} ერთეული დაბრუნდება მარაგში.
                </p>
              )}
            </div>
          )}

          {(target === "REFUSED" || target === "RETURNED") && (
            <div className="space-y-3">
              <Field label="რატომ მოვიდა უკან?" hint="ითვლება ფინანსებში, უარების მიზეზებში.">
                <NativeSelect
                  value={reason === "" ? "" : (REFUSAL_REASONS as readonly string[]).includes(reason) ? reason : OTHER}
                  onChange={(e) => setReason(e.target.value === OTHER ? " " : e.target.value)}
                >
                  <option value="">მიზეზი უცნობია</option>
                  {REFUSAL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  <option value={OTHER}>სხვა</option>
                </NativeSelect>
              </Field>
              {reason !== "" && !(REFUSAL_REASONS as readonly string[]).includes(reason) && (
                <Field label="სხვა მიზეზი">
                  <Input value={reason.trimStart()} onChange={(e) => setReason(e.target.value || " ")} maxLength={200} autoFocus />
                </Field>
              )}
              <Field label="კურიერის საფასური ამ ამანათისთვის, ₾"
                hint="ჩაიწერება ზარალად ამ შეკვეთაზე. უარზე კურიერის საფასური იგივეა, რაც მიწოდებაზე.">
                <Input type="number" step="0.01" min={0} value={fee} onChange={(e) => setFee(e.target.value)} className="text-right tabular-nums" />
              </Field>
              {target === "REFUSED" && (
                <p className="rounded-lg bg-zinc-50 px-3 py-2 text-body text-zinc-700">
                  პროდუქტი დაბრუნდება მარაგში. შემოსავალი არ ჩაითვლება.
                </p>
              )}
              {target === "RETURNED" && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-body text-red-800">
                  მომხმარებელს დაუბრუნდება {money(order.cashCollected ?? order.expectedPrice)} ბანკიდან, პროდუქტი დაბრუნდება მარაგში.
                </p>
              )}
            </div>
          )}

          {target === "CANCELLED" && (
            <Field label="მიზეზი (არასავალდებულო)">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}

          {target && !["DELIVERED", "REFUSED", "RETURNED", "CANCELLED"].includes(target) && (
            <p>გადავიდეს სტატუსზე „{STAGE_LABELS[target]}“?</p>
          )}

          {error && <p className="whitespace-pre-line text-red-700">{error}</p>}

          {target && (
            <DialogFooter>
              <Button variant="outline" onClick={() => { setTarget(null); setError(""); }} disabled={busy}>
                უკან
              </Button>
              <Button onClick={submit} loading={busy}>
                დადასტურება: {STAGE_LABELS[target]}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
