"use client";

import { useState } from "react";
import { dateInputValue } from "@/lib/time";
import { Plus } from "lucide-react";
import {
  addPurchasePayment,
  deletePurchaseAction,
  deletePurchasePayment,
  receivePurchaseAction,
  setPurchaseInTransit,
  undoReceiveAction,
} from "@/actions/admin/purchases-actions";
import type { PurchaseView } from "@/services/purchases/purchase.service";
import type { CostKind } from "@/lib/purchases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { COST_LABELS, MODE_LABELS, PurchaseFormDialog, type ProductOption } from "./PurchaseFormDialog";
import { formatMoney } from "@/lib/money";

const money = formatMoney;
const date = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("ka-GE") : "—");

const STATUS: Record<string, { label: string; cls: string }> = {
  ORDERED: { label: "შეკვეთილია", cls: "bg-zinc-100 text-zinc-700" },
  IN_TRANSIT: { label: "გზაშია", cls: "bg-blue-100 text-blue-700" },
  RECEIVED: { label: "მიღებულია", cls: "bg-green-100 text-green-700" },
  CANCELLED: { label: "გაუქმებული", cls: "bg-red-100 text-red-700" },
};

type Props = {
  purchases: PurchaseView[];
  products: ProductOption[];
  weights: Record<string, number>;
  defaultUnitWeightKg: number;
};

export function PurchasesView({ purchases, products, weights, defaultUnitWeightKg }: Props) {
  const open = purchases.filter((p) => p.status === "ORDERED" || p.status === "IN_TRANSIT");
  const inTransitValue = open.reduce((s, p) => s + p.totals.total, 0);
  const unpaid = purchases.reduce((s, p) => s + Math.max(0, p.totals.outstanding), 0);
  const formProps = { products, weights, defaultUnitWeightKg };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">შესყიდვები</h1>
        <PurchaseFormDialog purchase={null} {...formProps}
          trigger={(o) => <Button onClick={o}><Plus className="size-4 mr-1" /> ახალი შესყიდვა</Button>} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border p-4">
          <div className="text-sm text-zinc-500">გზაში / შეკვეთილი</div>
          <div className="text-2xl font-bold">{money(inTransitValue)}</div>
          <div className="text-xs text-zinc-500">{open.length} შესყიდვა, ჯერ არ არის მარაგში</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-sm text-zinc-500">გადასახდელი</div>
          <div className={`text-2xl font-bold ${unpaid > 0 ? "text-amber-700" : ""}`}>{money(unpaid)}</div>
          <div className="text-xs text-zinc-500">ჯამი მინუს გადახდილი, ყველა შესყიდვაზე</div>
        </div>
      </div>

      {purchases.length === 0 && (
        <p className="text-sm text-zinc-500">შესყიდვები ჯერ არ არის. დაამატეთ პირველი — მიღებისას მარაგი და თვითღირებულება ავტომატურად განახლდება.</p>
      )}

      {purchases.map((p) => <PurchaseCard key={p.id} p={p} {...formProps} />)}
    </>
  );
}

function PurchaseCard({ p, ...formProps }: { p: PurchaseView } & Omit<Props, "purchases">) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isOpen = p.status === "ORDERED" || p.status === "IN_TRANSIT";
  const status = STATUS[p.status];

  const act = async (fn: () => Promise<{ success: boolean; error?: string }>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError("");
    const res = await fn().catch(() => ({ success: false, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) setError(res.error ?? "შეცდომა");
  };

  return (
    <Card>
      <CardContent className="pt-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold">{p.supplier || "მომწოდებელი არ არის მითითებული"}</span>
              <span className="text-sm">{MODE_LABELS[p.shippingMode]}</span>
              <span className={`text-xs rounded px-2 py-0.5 ${status.cls}`}>{status.label}</span>
            </div>
            <div className="text-xs text-zinc-500 mt-1">
              შეკვეთილი {date(p.orderedAt)}
              {p.status === "RECEIVED" ? ` · მიღებული ${date(p.receivedAt)}` : p.expectedAt ? ` · მოსალოდნელი ${date(p.expectedAt)}` : ""}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {isOpen && (
              <PurchaseFormDialog purchase={p} {...formProps}
                trigger={(o) => <Button size="sm" variant="outline" onClick={o} disabled={busy}>რედაქტირება</Button>} />
            )}
            {p.status === "ORDERED" && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => setPurchaseInTransit(p.id, true))}>გზაშია</Button>
            )}
            {p.status === "IN_TRANSIT" && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => setPurchaseInTransit(p.id, false))}>↶ შეკვეთილი</Button>
            )}
            {isOpen && <ReceiveDialog p={p} />}
            {p.status === "RECEIVED" && (
              <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => act(() => undoReceiveAction(p.id),
                  "მიღება გაუქმდება: ერთეულები მარაგიდან გამოაკლდება და საშუალო თვითღირებულება აღდგება. გავაგრძელოთ?")}>
                ↶ მიღების გაუქმება
              </Button>
            )}
            <PaymentsDialog p={p} />
            {isOpen && p.payments.length === 0 && (
              <Button size="sm" variant="ghost" className="text-red-600" disabled={busy}
                onClick={() => act(() => deletePurchaseAction(p.id), "შესყიდვა წაიშლება. გავაგრძელოთ?")}>
                წაშლა
              </Button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-zinc-500 text-left">
              <tr>
                <th className="py-1 pr-2">პროდუქტი</th>
                <th className="py-1 pr-2">რაოდ.</th>
                <th className="py-1 pr-2">ფასი</th>
                <th className="py-1 pr-2">ხარჯების წილი</th>
                <th className="py-1 pr-2">თვითღირ. (1 ერთ.)</th>
              </tr>
            </thead>
            <tbody>
              {p.lines.map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="py-1.5 pr-2">{l.productTitle}</td>
                  <td className="py-1.5 pr-2">
                    {l.receivedQuantity != null && l.receivedQuantity !== l.quantity
                      ? <span className="text-amber-700">{l.receivedQuantity}/{l.quantity}</span>
                      : l.quantity}
                  </td>
                  <td className="py-1.5 pr-2">{money(l.unitPrice)}</td>
                  <td className="py-1.5 pr-2 text-zinc-600">{money(l.extras)}</td>
                  <td className="py-1.5 pr-2 font-medium">
                    {l.landedPreview != null ? money(l.landedPreview) : "—"}
                    {l.landedUnitCost == null && l.landedPreview != null && <span className="text-xs text-zinc-400"> (წინასწ.)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>საქონელი: {money(p.totals.goods)}</span>
          {p.costs.map((c) => (
            <span key={c.id} className="text-zinc-600">{COST_LABELS[c.kind as CostKind]}: {money(c.amount)}{c.note ? ` (${c.note})` : ""}</span>
          ))}
          <span className="font-semibold">სულ: {money(p.totals.total)}</span>
          <span>გადახდილი: {money(p.totals.paid)}</span>
          {Math.abs(p.totals.outstanding) > 0.004 && (
            <span className={p.totals.outstanding > 0 ? "text-amber-700 font-medium" : "text-blue-700"}>
              {p.totals.outstanding > 0 ? `დარჩა გადასახდელი: ${money(p.totals.outstanding)}` : `ზედმეტად გადახდილი: ${money(-p.totals.outstanding)}`}
            </span>
          )}
        </div>
        {p.notes && <p className="text-xs text-zinc-500 whitespace-pre-line">{p.notes}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </CardContent>
    </Card>
  );
}

function ReceiveDialog({ p }: { p: PurchaseView }) {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [receivedAt, setReceivedAt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const openDialog = () => {
    setCounts(Object.fromEntries(p.lines.map((l) => [l.id, String(l.quantity)])));
    setReceivedAt(dateInputValue());
    setError("");
    setOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    const received = Object.fromEntries(p.lines.map((l) => [l.id, Math.max(0, Math.round(Number(counts[l.id]) || 0))]));
    const res = await receivePurchaseAction(p.id, { receivedAt, received })
      .catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    setOpen(false);
  };

  return (
    <>
      <Button size="sm" onClick={openDialog}>მიღება</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>შესყიდვის მიღება</DialogTitle>
            <DialogDescription>
              დათვალეთ რა ჩამოვიდა. მარაგი გაიზრდება და საშუალო თვითღირებულება განახლდება.
              ნაკლებად ჩამოსული ერთეულების ღირებულება დანარჩენებზე გადანაწილდება.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {p.lines.map((l) => (
              <div key={l.id} className="grid grid-cols-[1fr_90px] gap-2 items-center text-sm">
                <span>{l.productTitle} <span className="text-zinc-500">(შეკვეთილი {l.quantity})</span></span>
                <Input type="number" min={0} value={counts[l.id] ?? ""} onChange={(e) => setCounts({ ...counts, [l.id]: e.target.value })} />
              </div>
            ))}
            <div className="grid grid-cols-[1fr_150px] gap-2 items-center text-sm pt-2">
              <Label>მიღების თარიღი</Label>
              <Input type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
            </div>
            <p className="text-xs text-zinc-500">
              ყველა ხარჯი (ტრანსპორტირება, განბაჟება) უკვე შეყვანილია? თუ მოგვიანებით გაიგებთ, მიღება შეგიძლიათ გააუქმოთ, ხარჯი დაამატოთ და თავიდან მიიღოთ.
            </p>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} disabled={busy}>{busy ? "..." : "მიღება"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PaymentsDialog({ p }: { p: PurchaseView }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [payer, setPayer] = useState<"COMPANY" | "FOUNDER">("COMPANY");
  const [paidAt, setPaidAt] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const openDialog = () => {
    setAmount(p.totals.outstanding > 0 ? String(p.totals.outstanding) : "");
    setPaidAt(dateInputValue());
    setNote("");
    setError("");
    setOpen(true);
  };

  const run = async (fn: () => Promise<{ success: boolean; error?: string }>) => {
    setBusy(true);
    setError("");
    const res = await fn().catch(() => ({ success: false, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) setError(res.error ?? "შეცდომა");
    return res.success;
  };

  const add = async () => {
    if (await run(() => addPurchasePayment(p.id, { amount: Number(amount.replace(",", ".")), payer, paidAt, note }))) {
      setAmount("");
      setNote("");
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={openDialog}>
        გადახდები{p.payments.length ? ` (${p.payments.length})` : ""}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>გადახდები</DialogTitle>
            <DialogDescription>
              სულ {money(p.totals.total)} · გადახდილი {money(p.totals.paid)}.
              კომპანიის ანგარიშიდან = ბანკის გასავალი; დამფუძნებლის = კომპანიის ვალი დამფუძნებლისადმი.
              შესყიდვა ხარჯი არ არის — მოგებაში აისახება გაყიდვისას, თვითღირებულებით.
            </DialogDescription>
          </DialogHeader>

          {p.payments.length > 0 && (
            <div className="divide-y rounded border text-sm">
              {p.payments.map((pay) => (
                <div key={pay.id} className="flex items-center justify-between gap-2 p-2">
                  <div>
                    <div className="font-medium">{money(pay.amount)} <span className="text-xs text-zinc-500">{pay.payer === "COMPANY" ? "კომპანია" : "დამფუძნებელი"}</span></div>
                    <div className="text-xs text-zinc-500">{date(pay.paidAt)}{pay.note ? ` · ${pay.note}` : ""}</div>
                  </div>
                  <Button size="sm" variant="ghost" className="text-red-600" disabled={busy}
                    onClick={() => window.confirm("გადახდა და მისი ბანკის/ვალის ჩანაწერი წაიშლება. გავაგრძელოთ?") && run(() => deletePurchasePayment(pay.id))}>
                    წაშლა
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">თანხა (₾)</Label>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">ვინ გადაიხადა</Label>
              <select className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={payer}
                onChange={(e) => setPayer(e.target.value as "COMPANY" | "FOUNDER")}>
                <option value="COMPANY">კომპანიის ანგარიში</option>
                <option value="FOUNDER">დამფუძნებელი (პირადი)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">თარიღი</Label>
              <Input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">შენიშვნა</Label>
              <Input placeholder="მომწოდებელი, კარგო..." value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>დახურვა</Button>
            <Button onClick={add} disabled={busy || !(Number(amount.replace(",", ".")) > 0)}>{busy ? "..." : "გადახდის დამატება"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
