"use client";

import { useState } from "react";
import { getCostRepairPlan, runCostRepair } from "@/actions/admin/settings-actions";
import type { CostRepairPlan } from "@/services/orders/cost-fill";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";

const money = formatMoney;

/** One-off: fill the unit cost of orders that were saved with 0. */
export function CostRepairCard() {
  const [plan, setPlan] = useState<CostRepairPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const check = async () => {
    setBusy(true);
    setMessage("");
    const res = await getCostRepairPlan();
    setBusy(false);
    if (!res.success) return setMessage(res.error);
    setPlan(res.data ?? null);
  };

  const apply = async () => {
    setBusy(true);
    const res = await runCostRepair();
    setBusy(false);
    if (!res.success) return setMessage(res.error);
    setPlan(null);
    setMessage(`შეივსო ${res.data} შეკვეთა. თითოეულის ისტორიაში ჩაიწერა.`);
  };

  const fromShipment = plan?.fills.filter((f) => f.source === "shipment").length ?? 0;
  const impact = plan?.fills.reduce((s, f) => s + f.profitImpact, 0) ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>თვითღირებულების შევსება</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-zinc-600">
          შეკვეთები, რომლებიც თვითღირებულების გარეშე (0) შეინახა, მოგებას ზრდიან. აქ ერთხელ შეივსება:
          გაგზავნილზე — გაგზავნის დღის ფასით, დანარჩენზე — მარაგის ახლანდელი საშუალო ფასით.
          ახალ შეკვეთებს ეს ავტომატურად ევსებათ დადასტურებისას.
        </p>

        {!plan && (
          <Button variant="outline" onClick={check} disabled={busy}>{busy ? "..." : "შემოწმება"}</Button>
        )}

        {plan && plan.fills.length === 0 && (
          <p className="text-green-700">
            ✓ შესავსები შეკვეთა არ არის.
            {plan.unknown > 0 && <span className="text-zinc-600"> ({plan.unknown} შეკვეთის პროდუქტს ფასი არ აქვს მარაგში.)</span>}
          </p>
        )}

        {plan && plan.fills.length > 0 && (
          <div className="space-y-3">
            <p>
              შეივსება <b>{plan.fills.length}</b> შეკვეთა ({fromShipment} — გაგზავნის ფასით, {plan.fills.length - fromShipment} — საშუალო ფასით).
              {impact > 0 && <> მიტანილი შეკვეთების მოგება შემცირდება <b>{money(impact)}</b>-ით.</>}
              {plan.unknown > 0 && <span className="text-zinc-600"> {plan.unknown} შეკვეთა დარჩება — მათ პროდუქტს ფასი არ აქვს მარაგში.</span>}
            </p>
            <div className="max-h-64 overflow-y-auto rounded border">
              <table className="w-full text-xs">
                <thead className="bg-zinc-50 text-left">
                  <tr><th className="p-2">მომხმარებელი</th><th className="p-2">პროდუქტი</th><th className="p-2">სტატუსი</th><th className="p-2">ფასი (1 ერთ.)</th></tr>
                </thead>
                <tbody>
                  {plan.fills.map((f) => (
                    <tr key={f.id} className="border-t">
                      <td className="p-2">{f.customerName}</td>
                      <td className="p-2">{f.productTitle ?? "—"}</td>
                      <td className="p-2">{STAGE_LABELS[f.status]}</td>
                      <td className="p-2">{money(f.cost)} <span className="text-zinc-500">{f.source === "shipment" ? "გაგზ." : "საშ."}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2">
              <Button onClick={apply} disabled={busy}>{busy ? "..." : `შევსება (${plan.fills.length})`}</Button>
              <Button variant="outline" onClick={() => setPlan(null)} disabled={busy}>გაუქმება</Button>
            </div>
          </div>
        )}

        {message && <p className="text-zinc-700">{message}</p>}
      </CardContent>
    </Card>
  );
}
