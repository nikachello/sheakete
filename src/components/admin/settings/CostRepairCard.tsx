"use client";

import { useState } from "react";
import { getCostRepairPlan, runCostRepair } from "@/actions/admin/settings-actions";
import type { CostRepairPlan } from "@/services/orders/cost-fill";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
      <CardHeaderRow
        title="თვითღირებულების შევსება"
        description="შეკვეთები, რომლებიც თვითღირებულების გარეშე (0) შეინახა, მოგებას ზრდიან. აქ ერთხელ შეივსება: გაგზავნილზე გაგზავნის დღის ფასით, დანარჩენზე მარაგის ახლანდელი საშუალო ფასით. ახალ შეკვეთებს ეს ავტომატურად ევსებათ დადასტურებისას."
        actions={!plan && <Button variant="outline" size="sm" onClick={check} loading={busy}>შემოწმება</Button>}
      />
      <CardContent className="space-y-3">
        {plan && plan.fills.length === 0 && (
          <p className="flex flex-wrap items-center gap-2">
            <Badge tone="success">შესავსები შეკვეთა არ არის</Badge>
            {plan.unknown > 0 && <span className="text-zinc-500">{plan.unknown} შეკვეთის პროდუქტს ფასი არ აქვს მარაგში.</span>}
          </p>
        )}

        {plan && plan.fills.length > 0 && (
          <div className="space-y-3">
            <p>
              შეივსება <b>{plan.fills.length}</b> შეკვეთა ({fromShipment} გაგზავნის ფასით, {plan.fills.length - fromShipment} საშუალო ფასით).
              {impact > 0 && <> მიტანილი შეკვეთების მოგება შემცირდება <b>{money(impact)}</b>-ით.</>}
              {plan.unknown > 0 && <span className="text-zinc-500"> {plan.unknown} შეკვეთა დარჩება: მათ პროდუქტს ფასი არ აქვს მარაგში.</span>}
            </p>
            <TableBox className="max-h-64 rounded-lg border border-zinc-200">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>მომხმარებელი</TableHead>
                    <TableHead>პროდუქტი</TableHead>
                    <TableHead>სტატუსი</TableHead>
                    <TableHead numeric>ფასი (1 ერთ.)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plan.fills.map((f) => (
                    <TableRow key={f.id}>
                      <TableCell>{f.customerName}</TableCell>
                      <TableCell className="max-w-[240px] truncate">{f.productTitle ?? "—"}</TableCell>
                      <TableCell>{STAGE_LABELS[f.status]}</TableCell>
                      <TableCell numeric>
                        {money(f.cost)} <span className="text-caption text-zinc-500">{f.source === "shipment" ? "გაგზ." : "საშ."}</span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableBox>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPlan(null)} disabled={busy}>გაუქმება</Button>
              <Button onClick={apply} loading={busy}>შევსება ({plan.fills.length})</Button>
            </div>
          </div>
        )}

        {message && <p className="text-zinc-700">{message}</p>}
      </CardContent>
    </Card>
  );
}
