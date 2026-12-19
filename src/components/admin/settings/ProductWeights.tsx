"use client";

import { useState } from "react";
import { saveProductWeight } from "@/actions/admin/settings-actions";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/admin/ui/page";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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
    <TableRow>
      <TableCell className="max-w-[360px] truncate">{title}</TableCell>
      <TableCell numeric className="w-28">
        <Input
          className="ml-auto h-7 w-20 text-right tabular-nums"
          type="number"
          step="0.01"
          min={0.01}
          aria-label={`${title}: წონა, კგ`}
          value={value}
          placeholder={String(fallback)}
          onChange={(e) => { setValue(e.target.value); setState("idle"); }}
          onBlur={commit}
        />
      </TableCell>
      <TableCell className="w-24 text-caption">
        {state === "saving" && <span className="text-zinc-500">ინახება</span>}
        {state === "saved" && <span className="text-zinc-500">შენახულია</span>}
        {state === "error" && <span className="text-red-700">არასწორია</span>}
      </TableCell>
    </TableRow>
  );
}

export function ProductWeights({
  products, weights, defaultUnitWeightKg,
}: { products: { id: string; title: string }[]; weights: Record<string, number>; defaultUnitWeightKg: number }) {
  return (
    <Card>
      <CardHeaderRow
        title="პროდუქტების წონა (შეფუთვით, 1 ერთეული)"
        description={`ამანათის წონა = ერთეულის წონა × რაოდენობა. ცარიელი = ნაგულისხმევი (${defaultUnitWeightKg} კგ). ინახება ველიდან გასვლისას.`}
      />
      {products.length === 0 ? (
        <CardContent><EmptyState>პროდუქტები ვერ ჩაიტვირთა.</EmptyState></CardContent>
      ) : (
        <TableBox className="max-h-[480px] border-t border-zinc-200">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>პროდუქტი</TableHead>
                <TableHead numeric>კგ</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => (
                <WeightRow key={p.id} id={p.id} title={p.title} saved={weights[p.id]} fallback={defaultUnitWeightKg} />
              ))}
            </TableBody>
          </Table>
        </TableBox>
      )}
    </Card>
  );
}
