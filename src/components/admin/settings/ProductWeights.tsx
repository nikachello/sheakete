"use client";

import { useState } from "react";
import { saveProductWeight } from "@/actions/admin/settings-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

function WeightRow({ id, title, saved, fallback }: { id: string; title: string; saved: number | undefined; fallback: number }) {
  const [value, setValue] = useState(saved == null ? "" : String(saved));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  // Saves on blur, so a whole list can be filled with Tab.
  const commit = async () => {
    const trimmed = value.trim();
    const next = trimmed === "" ? null : Number(trimmed.replace(",", "."));
    if (next === (saved ?? null)) return;
    if (next !== null && !(next > 0)) return setState("error");
    setState("saving");
    const res = await saveProductWeight(id, next);
    setState(res.success ? "saved" : "error");
  };

  return (
    <tr className="border-b last:border-0">
      <td className="p-2">{title}</td>
      <td className="p-2">
        <Input
          className="h-8 w-24"
          type="number"
          step="0.01"
          min={0.01}
          value={value}
          placeholder={String(fallback)}
          onChange={(e) => { setValue(e.target.value); setState("idle"); }}
          onBlur={commit}
        />
      </td>
      <td className="p-2 text-xs w-24">
        {state === "saving" && <span className="text-zinc-500">...</span>}
        {state === "saved" && <span className="text-green-700">შენახულია</span>}
        {state === "error" && <span className="text-red-600">არასწორია</span>}
      </td>
    </tr>
  );
}

export function ProductWeights({
  products, weights, defaultUnitWeightKg,
}: { products: { id: string; title: string }[]; weights: Record<string, number>; defaultUnitWeightKg: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>პროდუქტების წონა (შეფუთვით, 1 ერთეული)</CardTitle>
        <p className="text-sm text-muted-foreground">
          ამანათის წონა = ერთეულის წონა × რაოდენობა. ცარიელი = ნაგულისხმევი ({defaultUnitWeightKg} კგ).
        </p>
      </CardHeader>
      <CardContent>
        {products.length === 0 ? (
          <p className="text-sm text-muted-foreground">პროდუქტები ვერ ჩაიტვირთა.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground border-b">
                <th className="p-2 font-medium">პროდუქტი</th>
                <th className="p-2 font-medium">კგ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <WeightRow key={p.id} id={p.id} title={p.title} saved={weights[p.id]} fallback={defaultUnitWeightKg} />
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
