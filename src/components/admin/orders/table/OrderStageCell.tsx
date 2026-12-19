"use client";

import { useState } from "react";
import type { Order, OrderStatus } from "@prisma-client";
import { changeOrderStage, undoOrderStage } from "@/actions/admin/orders-actions";
import { NEXT_STAGES, STAGE_COLORS, STAGE_LABELS } from "@/lib/orders/stages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export function StageBadge({ order }: { order: Pick<Order, "status" | "quantity" | "deliveredQuantity"> }) {
  const partial = order.status === "DELIVERED" && order.deliveredQuantity != null;
  return (
    <span className={`inline-block whitespace-nowrap px-2 py-1 rounded-full text-white text-xs font-semibold ${STAGE_COLORS[order.status]}`}>
      {STAGE_LABELS[order.status]}
      {partial && ` (${order.deliveredQuantity}/${order.quantity})`}
    </span>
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
        return run(() => changeOrderStage(order.id, { to: "REFUSED", returnFee: parseFloat(fee) || 0 }));
      case "RETURNED":
        return run(() => changeOrderStage(order.id, { to: "RETURNED", returnFee: parseFloat(fee) || 0 }));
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
        className="cursor-pointer hover:opacity-80"
      >
        <StageBadge order={order} />
      </button>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>სტატუსის შეცვლა</DialogTitle>
            <DialogDescription>
              ახლა: {STAGE_LABELS[order.status]}
            </DialogDescription>
          </DialogHeader>

          {!target && (
            <div className="flex flex-col gap-2">
              {options.map((s) => (
                <Button key={s} variant="outline" className="justify-start" onClick={() => setTarget(s)}>
                  <span className={`size-2.5 rounded-full ${STAGE_COLORS[s]}`} />
                  {STAGE_LABELS[s]}
                </Button>
              ))}
              {canUndo && (
                <Button
                  variant="ghost"
                  className="justify-start text-zinc-600"
                  disabled={busy}
                  onClick={() => run(() => undoOrderStage(order.id))}
                >
                  ↶ უკან დაბრუნება: {STAGE_LABELS[order.previousStatus!]}
                </Button>
              )}
              {order.previousStatus && order.remittanceId && (
                <p className="text-xs text-zinc-500">
                  უკან დაბრუნება შეუძლებელია — შეკვეთა უკვე შედის კურიერის ჩარიცხვაში.
                </p>
              )}
            </div>
          )}

          {target === "DELIVERED" && (
            <div className="space-y-3">
              <div>
                <Label>რამდენი ერთეული დაიტოვა მომხმარებელმა? (სულ {order.quantity})</Label>
                <Input type="number" min={1} max={order.quantity} value={kept} onChange={(e) => onKeptChange(e.target.value)} />
              </div>
              <div>
                <Label>რეალურად გადახდილი თანხა</Label>
                <Input type="number" step="0.01" min={0} value={cash} onChange={(e) => setCash(e.target.value)} />
              </div>
              {partial && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded p-2">
                  ნაწილობრივი მიტანა: {order.quantity - keptNumber} ერთეული დაბრუნდება მარაგში.
                </p>
              )}
            </div>
          )}

          {(target === "REFUSED" || target === "RETURNED") && (
            <div className="space-y-3">
              <div>
                <Label>კურიერის საფასური ამ ამანათისთვის</Label>
                <Input type="number" step="0.01" min={0} value={fee} onChange={(e) => setFee(e.target.value)} />
                <p className="text-xs text-zinc-500 mt-1">
                  ჩაიწერება ზარალად ამ შეკვეთაზე. უარზე კურიერის საფასური იგივეა, რაც მიწოდებაზე.
                </p>
              </div>
              {target === "REFUSED" && (
                <p className="text-xs text-zinc-600 bg-zinc-50 rounded p-2">
                  პროდუქტი დაბრუნდება მარაგში. შემოსავალი არ ჩაითვლება.
                </p>
              )}
              {target === "RETURNED" && (
                <p className="text-xs text-red-700 bg-red-50 rounded p-2">
                  მომხმარებელს დაუბრუნდება {money(order.cashCollected ?? order.expectedPrice)} ბანკიდან, პროდუქტი დაბრუნდება მარაგში.
                </p>
              )}
            </div>
          )}

          {target === "CANCELLED" && (
            <div>
              <Label>მიზეზი (არასავალდებულო)</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}

          {target && !["DELIVERED", "REFUSED", "RETURNED", "CANCELLED"].includes(target) && (
            <p className="text-sm">გადავიდეს სტატუსზე „{STAGE_LABELS[target]}“?</p>
          )}

          {error && <p className="text-sm text-red-600 whitespace-pre-line">{error}</p>}

          {target && (
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => { setTarget(null); setError(""); }} disabled={busy}>
                უკან
              </Button>
              <Button onClick={submit} disabled={busy}>
                {busy ? "..." : `დადასტურება: ${STAGE_LABELS[target]}`}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
