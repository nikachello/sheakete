"use client";

import { useState } from "react";
import { dateInputValue } from "@/lib/time";
import { Plus, Trash2 } from "lucide-react";
import { savePurchaseAction } from "@/actions/admin/purchases-actions";
import { allocate, type CostKind } from "@/lib/purchases";
import type { PurchaseView } from "@/services/purchases/purchase.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/admin/ui/field";
import { SectionLabel } from "@/components/admin/ui/page";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";

export type ProductOption = { id: string; title: string };
type Mode = "AIR" | "LAND" | "SEA";

export const MODE_LABELS: Record<Mode, string> = { AIR: "საჰაერო", LAND: "სახმელეთო", SEA: "საზღვაო" };
export const COST_LABELS: Record<CostKind, string> = {
  FREIGHT: "ტრანსპორტირება (წონით)",
  CUSTOMS: "განბაჟება (ღირებულებით)",
  OTHER: "სხვა (ღირებულებით)",
};

const num = (s: string) => Number(s.trim().replace(",", ".")) || 0;
const day = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const money = formatMoney;

type Line = { productId: string; quantity: string; unitPrice: string };
type Cost = { kind: CostKind; amount: string; note: string };

function initial(p: PurchaseView | null, today: string) {
  return {
    supplier: p?.supplier ?? "",
    shippingMode: (p?.shippingMode ?? "AIR") as Mode,
    orderedAt: p ? day(p.orderedAt) : today,
    expectedAt: day(p?.expectedAt),
    notes: p?.notes ?? "",
    lines: p
      ? p.lines.map((l) => ({ productId: l.productId, quantity: String(l.quantity), unitPrice: String(l.unitPrice) }))
      : [{ productId: "", quantity: "", unitPrice: "" }],
    costs: p
      ? p.costs.map((c) => ({ kind: c.kind as CostKind, amount: String(c.amount), note: c.note ?? "" }))
      : [{ kind: "FREIGHT" as CostKind, amount: "", note: "" }],
  };
}

export function PurchaseFormDialog({
  purchase, products, weights, defaultUnitWeightKg, trigger,
}: {
  purchase: PurchaseView | null;
  products: ProductOption[];
  weights: Record<string, number>;
  defaultUnitWeightKg: number;
  trigger: (open: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(() => initial(purchase, ""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const openDialog = () => {
    setF(initial(purchase, dateInputValue()));
    setError("");
    setOpen(true);
  };

  // Titles of products that left the catalogue still show on old batches.
  const titleOf = (productId: string) =>
    products.find((p) => p.id === productId)?.title ??
    purchase?.lines.find((l) => l.productId === productId)?.productTitle ?? "";
  const options = [
    ...products,
    ...(purchase?.lines ?? [])
      .filter((l) => !products.some((p) => p.id === l.productId))
      .map((l) => ({ id: l.productId, title: l.productTitle })),
  ];

  const setLine = (i: number, patch: Partial<Line>) =>
    setF((prev) => ({ ...prev, lines: prev.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const setCost = (i: number, patch: Partial<Cost>) =>
    setF((prev) => ({ ...prev, costs: prev.costs.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  // Live landed-cost preview, same maths the server uses at receipt.
  const preview = allocate(
    f.lines.map((l) => ({
      quantity: num(l.quantity), unitPrice: num(l.unitPrice),
      unitWeightKg: weights[l.productId] ?? defaultUnitWeightKg,
    })),
    f.costs.map((c) => ({ kind: c.kind, amount: num(c.amount) })),
  );
  const goods = preview.reduce((s, p) => s + p.goods, 0);
  const extras = f.costs.reduce((s, c) => s + num(c.amount), 0);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await savePurchaseAction({
        supplier: f.supplier,
        shippingMode: f.shippingMode,
        orderedAt: f.orderedAt,
        expectedAt: f.expectedAt || null,
        notes: f.notes,
        lines: f.lines
          .filter((l) => l.productId)
          .map((l) => ({ productId: l.productId, productTitle: titleOf(l.productId), quantity: Math.round(num(l.quantity)), unitPrice: num(l.unitPrice) })),
        costs: f.costs.filter((c) => num(c.amount) > 0).map((c) => ({ kind: c.kind, amount: num(c.amount), note: c.note })),
      }, purchase?.id);
      if (!res.success) return setError(res.error);
      setOpen(false);
    } catch {
      setError("დაფიქსირდა შეცდომა. სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {trigger(openDialog)}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[760px]">
          <DialogHeader>
            <DialogTitle>{purchase ? "შესყიდვის რედაქტირება" : "ახალი შესყიდვა"}</DialogTitle>
            <DialogDescription>
              ფასები ლარში. ტრანსპორტირება ნაწილდება პროდუქტების წონით, განბაჟება და სხვა ხარჯი ღირებულებით.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="მომწოდებელი" className="sm:col-span-2">
              <Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
            </Field>
            <Field label="ტრანსპორტი" className="sm:col-span-2">
              <NativeSelect value={f.shippingMode} onChange={(e) => setF({ ...f, shippingMode: e.target.value as Mode })}>
                {(Object.keys(MODE_LABELS) as Mode[]).map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
              </NativeSelect>
            </Field>
            <Field label="შეკვეთის თარიღი" className="sm:col-span-2">
              <Input type="date" value={f.orderedAt} onChange={(e) => setF({ ...f, orderedAt: e.target.value })} />
            </Field>
            <Field label="მოსალოდნელი ჩამოსვლა" className="sm:col-span-2">
              <Input type="date" value={f.expectedAt} onChange={(e) => setF({ ...f, expectedAt: e.target.value })} />
            </Field>
          </div>

          <div className="space-y-2">
            <SectionLabel className="border-t border-zinc-200 pt-3">პროდუქტები</SectionLabel>
            <div className="grid grid-cols-[1fr_80px_100px_110px_28px] gap-2 text-caption text-zinc-500">
              <span>პროდუქტი</span><span className="text-right">რაოდ.</span><span className="text-right">ფასი (1 ერთ.)</span><span className="text-right">თვითღირ. (1 ერთ.)</span><span />
            </div>
            {f.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_80px_100px_110px_28px] items-center gap-2">
                <NativeSelect value={l.productId} aria-label="პროდუქტი" onChange={(e) => setLine(i, { productId: e.target.value })}>
                  <option value="">აირჩიეთ</option>
                  {options.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </NativeSelect>
                <Input type="number" min={1} aria-label="რაოდენობა" className="text-right tabular-nums" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                <Input type="number" step="0.01" aria-label="ფასი" className="text-right tabular-nums" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} />
                <span className="text-right font-bold tabular-nums" title={`+${money(preview[i]?.extras ?? 0)} ხარჯებიდან`}>
                  {preview[i]?.landedUnitCost != null && num(l.quantity) > 0 ? money(preview[i].landedUnitCost!) : <span className="font-normal text-zinc-400">—</span>}
                </span>
                <Button size="icon-sm" variant="ghost" className="text-zinc-500 hover:text-red-700" disabled={f.lines.length === 1}
                  title="ხაზის წაშლა" aria-label="ხაზის წაშლა"
                  onClick={() => setF({ ...f, lines: f.lines.filter((_, j) => j !== i) })}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setF({ ...f, lines: [...f.lines, { productId: "", quantity: "", unitPrice: "" }] })}>
              <Plus /> პროდუქტი
            </Button>
          </div>

          <div className="space-y-2">
            <SectionLabel className="border-t border-zinc-200 pt-3">დამატებითი ხარჯები</SectionLabel>
            {f.costs.map((c, i) => (
              <div key={i} className="grid grid-cols-[200px_110px_1fr_28px] items-center gap-2">
                <NativeSelect value={c.kind} aria-label="ხარჯის ტიპი" onChange={(e) => setCost(i, { kind: e.target.value as CostKind })}>
                  {(Object.keys(COST_LABELS) as CostKind[]).map((k) => <option key={k} value={k}>{COST_LABELS[k]}</option>)}
                </NativeSelect>
                <Input type="number" step="0.01" placeholder="თანხა" aria-label="თანხა" className="text-right tabular-nums" value={c.amount} onChange={(e) => setCost(i, { amount: e.target.value })} />
                <Input placeholder="შენიშვნა (კარგო, ბროკერი)" aria-label="შენიშვნა" value={c.note} onChange={(e) => setCost(i, { note: e.target.value })} />
                <Button size="icon-sm" variant="ghost" className="text-zinc-500 hover:text-red-700" title="ხარჯის წაშლა" aria-label="ხარჯის წაშლა"
                  onClick={() => setF({ ...f, costs: f.costs.filter((_, j) => j !== i) })}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setF({ ...f, costs: [...f.costs, { kind: "CUSTOMS", amount: "", note: "" }] })}>
              <Plus /> ხარჯი
            </Button>
          </div>

          <Field label="შენიშვნა">
            <Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </Field>

          <div className="rounded-lg bg-zinc-50 px-3 py-2.5 tabular-nums">
            საქონელი {money(goods)} + ხარჯები {money(extras)} = <b>{money(goods + extras)}</b>
          </div>

          {error && <p className="text-red-700">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} loading={busy}>შენახვა</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
