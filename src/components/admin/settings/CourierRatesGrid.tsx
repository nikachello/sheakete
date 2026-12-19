"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import type { CourierZone } from "@prisma-client";
import { ZONES, ZONE_LABELS, type CourierRateRow } from "@/lib/courier";
import { saveCourierRates } from "@/actions/admin/settings-actions";
import { Card, CardContent, CardFooter, CardHeaderRow } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Cell = { standard: string; express: string };
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));

/** Rows → an editable zones × brackets matrix. */
function toMatrix(rates: CourierRateRow[]) {
  const brackets = [...new Set(rates.map((r) => r.maxWeightKg))].sort((a, b) => a - b);
  if (!brackets.length) brackets.push(3.5);
  const cells = Object.fromEntries(
    ZONES.map((z) => [
      z,
      brackets.map((b) => {
        const r = rates.find((x) => x.zone === z && x.maxWeightKg === b);
        return { standard: r ? String(r.standardFee) : "", express: r ? String(r.expressFee) : "" };
      }),
    ]),
  ) as Record<CourierZone, Cell[]>;
  return { brackets: brackets.map(String), cells };
}

export function CourierRatesGrid({ rates }: { rates: CourierRateRow[] }) {
  const initial = toMatrix(rates);
  const [brackets, setBrackets] = useState(initial.brackets);
  const [cells, setCells] = useState(initial.cells);
  const [busy, setBusy] = useState(false);

  const setCell = (zone: CourierZone, i: number, patch: Partial<Cell>) =>
    setCells((prev) => ({ ...prev, [zone]: prev[zone].map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  const addBracket = () => {
    setBrackets((b) => [...b, ""]);
    setCells((prev) => Object.fromEntries(ZONES.map((z) => [z, [...prev[z], { standard: "", express: "" }]])) as typeof prev);
  };
  const removeBracket = (i: number) => {
    setBrackets((b) => b.filter((_, j) => j !== i));
    setCells((prev) => Object.fromEntries(ZONES.map((z) => [z, prev[z].filter((_, j) => j !== i)])) as typeof prev);
  };

  const save = async () => {
    const rows: CourierRateRow[] = [];
    for (const zone of ZONES) {
      brackets.forEach((b, i) => {
        const { standard, express } = cells[zone][i];
        if (standard.trim() === "" && express.trim() === "") return; // zone not served at this weight
        // Express left empty = same as standard.
        rows.push({ zone, maxWeightKg: num(b), standardFee: num(standard), expressFee: express.trim() === "" ? num(standard) : num(express) });
      });
    }
    if (rows.some((r) => [r.maxWeightKg, r.standardFee, r.expressFee].some((n) => !Number.isFinite(n)))) {
      return void toast.error("ყველა შევსებული ველი უნდა იყოს რიცხვი");
    }
    setBusy(true);
    const res = await saveCourierRates(rows);
    setBusy(false);
    if (res.success) toast.success("ტარიფები შენახულია");
    else toast.error(res.error);
  };

  const lower = (i: number) => (i === 0 ? "0" : brackets[i - 1] || "?");

  const cellInput = "h-7 w-16 text-right tabular-nums";

  return (
    <Card>
      <CardHeaderRow
        title="კურიერის ტარიფები"
        description="ზონა × წონა. თითო უჯრაში: სტანდარტი / ექსპრესი (ცარიელი ექსპრესი = სტანდარტის ტოლი). უარზე და დაბრუნებაზე კურიერის საფასური იგივეა, რაც მიწოდებაზე."
      />
      <CardContent className="overflow-x-auto">
        <table className="border-separate border-spacing-0 text-body">
          <thead>
            <tr>
              <th className="h-9 pr-3 text-left text-caption font-normal text-zinc-500">წონა, კგ</th>
              {brackets.map((b, i) => (
                <th key={i} className="px-2 font-normal">
                  <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                    <span className="text-caption text-zinc-500">{lower(i)} –</span>
                    <Input
                      className={cellInput}
                      type="number"
                      step="0.1"
                      aria-label="წონის ზედა ზღვარი"
                      value={b}
                      onChange={(e) => setBrackets((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                    {brackets.length > 1 && (
                      <Button type="button" size="icon-sm" variant="destructive-ghost" title="სვეტის წაშლა" aria-label="სვეტის წაშლა" onClick={() => removeBracket(i)}>
                        <X />
                      </Button>
                    )}
                  </div>
                </th>
              ))}
              <th className="px-2">
                <Button size="icon-sm" variant="ghost" title="წონის დამატება" aria-label="წონის დამატება" onClick={addBracket}>
                  <Plus />
                </Button>
              </th>
            </tr>
          </thead>
          <tbody>
            {ZONES.map((zone) => (
              <tr key={zone}>
                <td className="whitespace-nowrap border-t border-zinc-100 py-1.5 pr-3">{ZONE_LABELS[zone]}</td>
                {cells[zone].map((c, i) => (
                  <td key={i} className="border-t border-zinc-100 px-2 py-1.5">
                    <div className="flex items-center gap-1">
                      <Input className={cellInput} type="number" step="0.01" min={0} aria-label="სტანდარტი" value={c.standard} onChange={(e) => setCell(zone, i, { standard: e.target.value })} />
                      <span className="text-zinc-400">/</span>
                      <Input className={cellInput} type="number" step="0.01" min={0} aria-label="ექსპრესი" value={c.express} placeholder={c.standard} onChange={(e) => setCell(zone, i, { express: e.target.value })} />
                    </div>
                  </td>
                ))}
                <td className="border-t border-zinc-100" />
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
      <CardFooter>
        <Button onClick={save} loading={busy}>ტარიფების შენახვა</Button>
      </CardFooter>
    </Card>
  );
}
