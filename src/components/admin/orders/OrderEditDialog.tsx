"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import type { Order } from "@prisma-client";
import { removeOrder, updateOrder } from "@/actions/admin/orders-actions";
import { getCourierSetup, type CourierSetup } from "@/actions/admin/settings-actions";
import { getProducts } from "@/actions/admin/products-actions";
import { ZONE_LABELS, findPlace, parcelWeight, placeLabel, quote, zoneFor } from "@/lib/courier";
import { STAGE_LABELS } from "@/lib/orders/stages";
import type { OrderEditInput } from "@/validations/order.validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";

type Product = { _id: string; title: string };

const str = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const num = (s: string) => Number(s.trim().replace(",", "."));
const money = formatMoney;

/** Form state: every editable field as the string the input shows. */
function initialForm(o: Order) {
  return {
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    city: str(o.city),
    address: str(o.address),
    productId: str(o.productId),
    productTitle: str(o.productTitle),
    comboDetails: str(o.comboDetails),
    quantity: str(o.quantity),
    expectedPrice: str(o.expectedPrice),
    productCost: str(o.productCost),
    shippingFee: str(o.shippingFee),
    additionalCosts: str(o.additionalCosts),
    parcelWeightKg: str(o.parcelWeightKg),
    expressDelivery: o.expressDelivery,
    notes: str(o.notes),
    courierId: str(o.courierId),
    cashCollected: str(o.cashCollected ?? (o.status === "DELIVERED" || o.status === "RETURNED" ? o.expectedPrice : null)),
    deliveredQuantity: str(o.deliveredQuantity ?? o.quantity),
    returnFee: str(o.returnFee),
  };
}

function Field({ label, children, hint, className = "" }: { label: string; children: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={`space-y-1 ${className}`}>
      <Label className="text-xs">{label}</Label>
      {children}
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function OrderEditButton({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(() => initialForm(order));
  const [courier, setCourier] = useState<CourierSetup | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const paid = order.status === "DELIVERED" || order.status === "RETURNED";
  const hasReturnFee = order.status === "REFUSED" || order.status === "RETURNED";

  // Fresh form and reference data on every open, so it always edits the current order.
  const openDialog = () => {
    setF(initialForm(order));
    setError("");
    setConfirmDelete(false);
    setOpen(true);
    getCourierSetup().then(setCourier).catch(() => setCourier(null));
    getProducts().then(setProducts).catch(() => setProducts([]));
  };

  const set = <K extends keyof ReturnType<typeof initialForm>>(key: K, value: ReturnType<typeof initialForm>[K]) =>
    setF((prev) => ({ ...prev, [key]: value }));

  // ── Courier tariff check (a hint; never overwrites the stored fee by itself) ──
  const place = courier ? findPlace(courier.places, f.city) : null;
  const zone = place && courier ? zoneFor(place, courier.originMunicipality) : null;
  const quantity = parseInt(f.quantity) || 1;
  const unitWeight = courier ? courier.productWeights[f.productId] ?? courier.defaultUnitWeightKg : null;
  const weight = f.parcelWeightKg.trim() ? num(f.parcelWeightKg) : unitWeight != null ? parcelWeight(unitWeight, quantity) : NaN;
  const express = place ? f.expressDelivery && place.expressSupported : f.expressDelivery;
  const tariff = zone && courier && Number.isFinite(weight) ? quote(courier.rates, zone, weight, express) : null;
  const feeDiffers = tariff != null && Math.abs(tariff.fee - num(f.shippingFee)) > 0.001;

  const stockCost = courier?.unitCosts[f.productId] ?? null;

  // ── Money preview ──
  const net = num(f.cashCollected) - num(f.shippingFee) - num(f.additionalCosts);
  const netChanged = paid && order.actualPaidPrice != null && Number.isFinite(net) && Math.abs(net - order.actualPaidPrice) > 0.001;

  const submit = async () => {
    setBusy(true);
    setError("");
    const cityText = f.city.trim();
    const edit: OrderEditInput = {
      customerName: f.customerName,
      customerPhone: f.customerPhone,
      // A recognised place is stored with its canonical label; unchanged free text keeps its old link.
      city: place ? placeLabel(place) : cityText || null,
      courierLocationId: place ? place.id : cityText === (order.city ?? "") ? order.courierLocationId : null,
      address: f.address,
      productId: f.productId || null,
      productTitle: f.productTitle || null,
      comboDetails: f.comboDetails,
      quantity,
      expectedPrice: num(f.expectedPrice),
      productCost: num(f.productCost || "0"),
      shippingFee: num(f.shippingFee || "0"),
      additionalCosts: num(f.additionalCosts || "0"),
      parcelWeightKg: f.parcelWeightKg.trim() ? num(f.parcelWeightKg) : null,
      expressDelivery: express,
      notes: f.notes,
      ...(f.courierId !== str(order.courierId) ? { courierId: f.courierId || null } : {}),
      ...(paid && f.cashCollected.trim() ? { cashCollected: num(f.cashCollected) } : {}),
      ...(order.status === "DELIVERED" ? { deliveredQuantity: parseInt(f.deliveredQuantity) || null } : {}),
      ...(hasReturnFee ? { returnFee: num(f.returnFee || "0") } : {}),
    };
    try {
      const res = await updateOrder(order.id, edit, order.updatedAt);
      if (!res.success) return setError(res.error);
      setOpen(false);
    } catch {
      setError("დაფიქსირდა შეცდომა. სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await removeOrder(order.id, order.updatedAt);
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
      <Button size="icon" variant="ghost" className="size-7" title="რედაქტირება" onClick={openDialog}>
        <Pencil className="size-3.5" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>შეკვეთის რედაქტირება</DialogTitle>
            <DialogDescription>
              სტატუსი: {STAGE_LABELS[order.status]}. ყველა ცვლილება ჩაიწერება ისტორიაში.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="მომხმარებელი">
              <Input value={f.customerName} onChange={(e) => set("customerName", e.target.value)} />
            </Field>
            <Field label="ტელეფონი">
              <Input value={f.customerPhone} onChange={(e) => set("customerPhone", e.target.value)} />
            </Field>
            <Field
              label="ქალაქი / სოფელი"
              hint={courier && f.city.trim() ? (place && zone ? ZONE_LABELS[zone] : "კურიერის სიაში ვერ მოიძებნა") : null}
            >
              <Input value={f.city} list="edit-courier-places" autoComplete="off" onChange={(e) => set("city", e.target.value)} />
              <datalist id="edit-courier-places">
                {courier?.places.map((p) => <option key={p.id} value={placeLabel(p)} />)}
              </datalist>
            </Field>
            <Field label="მისამართი">
              <Input value={f.address} onChange={(e) => set("address", e.target.value)} />
            </Field>

            <Field label="პროდუქტი">
              <select
                className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
                value={f.productId}
                onChange={(e) => {
                  const p = products.find((x) => x._id === e.target.value);
                  setF((prev) => ({ ...prev, productId: e.target.value, productTitle: p?.title ?? prev.productTitle }));
                }}
              >
                {/* Keep the current product selectable even if it was removed from the shop. */}
                {!products.some((p) => p._id === f.productId) && (
                  <option value={f.productId}>{f.productTitle || "—"}</option>
                )}
                {products.map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
              </select>
            </Field>
            <Field label="კომბო / დეტალები">
              <Input value={f.comboDetails} onChange={(e) => set("comboDetails", e.target.value)} />
            </Field>
            <Field label="რაოდენობა" hint={order.status !== "PENDING" ? "მარაგი შესწორდება სხვაობით" : null}>
              <Input type="number" min={1} value={f.quantity} onChange={(e) => set("quantity", e.target.value)} />
            </Field>
            <Field label="ფასი (სულ)">
              <Input type="number" step="0.01" value={f.expectedPrice} onChange={(e) => set("expectedPrice", e.target.value)} />
            </Field>

            <div className="sm:col-span-2 border-t pt-3 text-sm font-semibold">ხარჯები</div>
            <Field
              label="თვითღირებულება (1 ერთ.)"
              hint={stockCost != null && Math.abs(stockCost - num(f.productCost || "0")) > 0.001 ? (
                <span className={num(f.productCost || "0") > 0 ? "" : "text-amber-700"}>
                  მარაგის საშუალო: {money(stockCost)} ·{" "}
                  <button type="button" className="underline" onClick={() => set("productCost", String(stockCost))}>გამოყენება</button>
                </span>
              ) : null}
            >
              <Input type="number" step="0.01" value={f.productCost} onChange={(e) => set("productCost", e.target.value)} />
            </Field>
            <Field label="დამატებითი ხარჯი">
              <Input type="number" step="0.01" value={f.additionalCosts} onChange={(e) => set("additionalCosts", e.target.value)} />
            </Field>
            <Field label="ამანათის წონა (კგ)" hint={!f.parcelWeightKg.trim() && Number.isFinite(weight) ? `პროდუქტის წონით: ${weight} კგ` : null}>
              <div className="flex items-center gap-3">
                <Input type="number" step="0.01" value={f.parcelWeightKg} placeholder={Number.isFinite(weight) ? String(weight) : ""}
                  onChange={(e) => set("parcelWeightKg", e.target.value)} />
                <label className="flex items-center gap-1.5 text-sm whitespace-nowrap">
                  <input type="checkbox" checked={f.expressDelivery} disabled={!!place && !place.expressSupported}
                    onChange={(e) => set("expressDelivery", e.target.checked)} />
                  ⚡ ექსპრესი
                </label>
              </div>
            </Field>
            <Field
              label="მიწოდების საფასური"
              hint={tariff ? (
                <span className={feeDiffers ? "text-amber-700" : ""}>
                  ტარიფით: {money(tariff.fee)} ({ZONE_LABELS[tariff.zone]}, {tariff.minKg}–{tariff.maxKg} კგ)
                  {feeDiffers && (
                    <> · <button type="button" className="underline" onClick={() => set("shippingFee", String(tariff.fee))}>გამოყენება</button></>
                  )}
                </span>
              ) : null}
            >
              <Input type="number" step="0.01" value={f.shippingFee} onChange={(e) => set("shippingFee", e.target.value)} />
            </Field>

            {(paid || hasReturnFee) && (
              <div className="sm:col-span-2 border-t pt-3 text-sm font-semibold">შედეგი</div>
            )}
            {paid && (
              <Field label="მომხმარებელმა გადაიხადა">
                <Input type="number" step="0.01" value={f.cashCollected} onChange={(e) => set("cashCollected", e.target.value)} />
              </Field>
            )}
            {order.status === "DELIVERED" && (
              <Field label={`დაიტოვა (სულ ${quantity})`} hint="ნაკლები = ნაწილობრივი მიტანა, დანარჩენი მარაგში ბრუნდება">
                <Input type="number" min={1} max={quantity} value={f.deliveredQuantity} onChange={(e) => set("deliveredQuantity", e.target.value)} />
              </Field>
            )}
            {hasReturnFee && (
              <Field label="დაბრუნების საფასური (კურიერი)">
                <Input type="number" step="0.01" value={f.returnFee} onChange={(e) => set("returnFee", e.target.value)} />
              </Field>
            )}

            {(courier?.couriers.length ?? 0) > 1 && (
              <Field label="კურიერი" hint={order.remittanceId ? "ანგარიშსწორებაშია — ვერ შეიცვლება" : !f.courierId ? "გაგზავნისას — ძირითადი" : null}>
                <select className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={f.courierId}
                  disabled={!!order.remittanceId} onChange={(e) => set("courierId", e.target.value)}>
                  <option value="">—</option>
                  {courier!.couriers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isDefault ? " (ძირითადი)" : ""}</option>)}
                </select>
              </Field>
            )}

            <Field label="შენიშვნა" className="sm:col-span-2">
              <Textarea rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </div>

          {paid && Number.isFinite(net) && (
            <div className="rounded-md bg-zinc-50 p-3 text-sm space-y-1">
              <p>
                კურიერი ჩარიცხავს: {money(num(f.cashCollected))} − {money(num(f.shippingFee || "0"))} − {money(num(f.additionalCosts || "0"))} ={" "}
                <b>{money(net)}</b>
                {netChanged && <span className="text-zinc-500"> (იყო {money(order.actualPaidPrice!)})</span>}
              </p>
              {netChanged && order.remittanceId && (
                <p className="text-amber-700">
                  შეკვეთა უკვე ანგარიშსწორებაშია. ჩარიცხული თანხა არ შეიცვლება (ეს რეალური ფაქტია) — შეიცვლება მოსალოდნელი თანხა და სხვაობა.
                </p>
              )}
              {order.status === "RETURNED" && (
                <p className="text-zinc-600">მომხმარებლის დაბრუნებული თანხაც გადაითვლება გადახდილი თანხით.</p>
              )}
            </div>
          )}

          {error && <p className="text-sm text-red-600 whitespace-pre-line">{error}</p>}

          {confirmDelete && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm space-y-2">
              <p className="font-medium text-red-800">შეკვეთა სამუდამოდ წაიშლება, ისტორიასთან ერთად.</p>
              <p className="text-red-700">
                {order.status === "CONFIRMED" && "დაჯავშნილი მარაგი გათავისუფლდება. "}
                {(order.status === "SHIPPED" || order.status === "DELIVERED") && "გაგზავნილი ერთეულები მარაგში დაბრუნდება. "}
                {order.status === "RETURNED" && "მომხმარებლის დაბრუნებული თანხის ჩანაწერიც წაიშლება. "}
                გამოიყენეთ მხოლოდ შეცდომით შეყვანილ შეკვეთაზე — უარი/გაუქმება ასე არ აღირიცხება.
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="destructive" onClick={remove} disabled={busy}>{busy ? "..." : "დიახ, წაშლა"}</Button>
                <Button size="sm" variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>არა</Button>
              </div>
            </div>
          )}

          <DialogFooter className="sm:justify-between">
            <Button
              variant="ghost"
              className="text-red-600 hover:text-red-700 hover:bg-red-50"
              onClick={() => setConfirmDelete(true)}
              disabled={busy || !!order.remittanceId}
              title={order.remittanceId ? "ანგარიშსწორებაში მყოფი შეკვეთა ვერ წაიშლება" : undefined}
            >
              შეკვეთის წაშლა
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
              <Button onClick={submit} disabled={busy}>{busy ? "..." : "შენახვა"}</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
