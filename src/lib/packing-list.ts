// The sheet printed for packing: what to take off the shelf (totals per
// product), then one block per parcel with who it goes to and how much the
// courier collects. Pure: builds the HTML, the browser prints it.

import { orderCode } from "./order-code";
import { formatMoney } from "./money";
import { formatPhone } from "./phone";

export interface PackingOrder {
  id: string;
  customerName: string;
  customerPhone: string;
  city: string | null;
  address: string | null;
  productTitle: string | null;
  comboDetails?: string | null;
  quantity: number;
  expectedPrice: number;
  notes: string | null;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Units to pick per product, largest first. */
export function pickTotals(orders: readonly PackingOrder[]): { product: string; units: number; parcels: number }[] {
  const by = new Map<string, { product: string; units: number; parcels: number }>();
  for (const o of orders) {
    const product = o.productTitle?.trim() || "პროდუქტი მითითებული არ არის";
    const row = by.get(product) ?? { product, units: 0, parcels: 0 };
    row.units += o.quantity;
    row.parcels += 1;
    by.set(product, row);
  }
  return [...by.values()].sort((a, b) => b.units - a.units || a.product.localeCompare(b.product, "ka"));
}

export function packingListHtml(orders: readonly PackingOrder[], printedAt: string): string {
  const e = escapeHtml;
  const totals = pickTotals(orders);
  const toCollect = orders.reduce((s, o) => s + o.expectedPrice, 0);
  const parcel = (o: PackingOrder, i: number) => `
    <section class="parcel">
      <div class="head"><span class="n">${i + 1}</span><b>${e(o.customerName)}</b><span class="code">${e(orderCode(o.id))}</span><span class="box"></span></div>
      <div>${e(formatPhone(o.customerPhone))}</div>
      <div>${e([o.city, o.address].filter(Boolean).join(", ") || "მისამართი დასაზუსტებელია")}</div>
      <div class="item">${e(o.productTitle ?? "—")} × ${o.quantity}${o.comboDetails ? ` <span class="muted">(${e(o.comboDetails)})</span>` : ""}</div>
      <div>ასაღები: <b>${e(formatMoney(o.expectedPrice))}</b></div>
      ${o.notes ? `<div class="muted">შენიშვნა: ${e(o.notes)}</div>` : ""}
    </section>`;
  return `<!DOCTYPE html>
<html lang="ka"><head><meta charset="utf-8"><title>შეფუთვის სია</title>
<style>
  body { font: 13px/1.45 system-ui, sans-serif; color: #111; margin: 24px; }
  h1 { font-size: 20px; margin: 0 0 2px; } h2 { font-size: 14px; margin: 20px 0 6px; }
  .muted { color: #555; }
  table { border-collapse: collapse; width: 100%; } td, th { border-bottom: 1px solid #ddd; padding: 4px 6px; text-align: left; }
  td.num, th.num { text-align: right; }
  .parcels { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .parcel { border: 1px solid #999; border-radius: 6px; padding: 8px 10px; break-inside: avoid; }
  .head { display: flex; align-items: center; gap: 8px; }
  .n { color: #555; } .code { font-family: ui-monospace, monospace; color: #555; }
  .box { margin-left: auto; width: 14px; height: 14px; border: 1px solid #111; }
  .item { margin-top: 4px; }
  @media print { body { margin: 0; } }
</style></head><body>
<h1>შეფუთვის სია</h1>
<div class="muted">${e(printedAt)} · ${orders.length} ამანათი · ასაღები სულ ${e(formatMoney(toCollect))}</div>
<h2>თაროდან ასაღები</h2>
<table><thead><tr><th>პროდუქტი</th><th class="num">ერთეული</th><th class="num">ამანათი</th></tr></thead><tbody>
${totals.map((t) => `<tr><td>${e(t.product)}</td><td class="num">${t.units}</td><td class="num">${t.parcels}</td></tr>`).join("")}
</tbody></table>
<h2>ამანათები</h2>
<div class="parcels">${orders.map(parcel).join("")}</div>
</body></html>`;
}
