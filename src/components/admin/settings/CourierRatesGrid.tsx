"use client";

import { useState } from "react";
import { Plus, X, Zap } from "lucide-react";
import type { CourierZone } from "@prisma-client";
import { ZONES, ZONE_LABELS, type CourierRateRow } from "@/lib/courier";
import { saveCourierRates } from "@/actions/admin/settings-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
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
    setStatus(null);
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
      return setStatus({ ok: false, text: "ყველა შევსებული ველი უნდა იყოს რიცხვი" });
    }
    setBusy(true);
    const res = await saveCourierRates(rows);
    setBusy(false);
    setStatus(res.success ? { ok: true, text: "შენახულია" } : { ok: false, text: res.error });
  };

  const lower = (i: number) => (i === 0 ? "0" : brackets[i - 1] || "?");

  return (
    <Card>
      <CardHeader>
        <CardTitle>კურიერის ტარიფები</CardTitle>
        <p className="text-sm text-muted-foreground">
          ზონა × წონა. მარცხენა რიცხვი — სტანდარტი, <Zap className="inline size-3 text-orange-500" /> — ექსპრესი
          (ცარიელი = სტანდარტის ტოლი). უარზე/დაბრუნებაზე კურიერის საფასური იგივეა, რაც მიწოდებაზე.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="text-sm">
          <thead>
            <tr>
              <th className="p-2 text-left font-medium text-muted-foreground">წონა, კგ</th>
              {brackets.map((b, i) => (
                <th key={i} className="p-2 font-medium">
                  <div className="flex items-center gap-1 justify-center whitespace-nowrap">
                    <span className="text-muted-foreground">{lower(i)} –</span>
                    <Input
                      className="h-8 w-16"
                      type="number"
                      step="0.1"
                      value={b}
                      onChange={(e) => setBrackets((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                    {brackets.length > 1 && (
                      <button type="button" title="სვეტის წაშლა" className="text-zinc-400 hover:text-red-600" onClick={() => removeBracket(i)}>
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th className="p-2">
                <Button size="icon" variant="ghost" className="size-8" title="წონის დამატება" onClick={addBracket}>
                  <Plus className="size-4" />
                </Button>
              </th>
            </tr>
          </thead>
          <tbody>
            {ZONES.map((zone) => (
              <tr key={zone} className="border-t">
                <td className="p-2 font-medium whitespace-nowrap">{ZONE_LABELS[zone]}</td>
                {cells[zone].map((c, i) => (
                  <td key={i} className="p-2">
                    <div className="flex items-center gap-1">
                      <Input className="h-8 w-16" type="number" step="0.01" min={0} value={c.standard} onChange={(e) => setCell(zone, i, { standard: e.target.value })} />
                      <Zap className="size-3 text-orange-500 shrink-0" />
                      <Input className="h-8 w-16" type="number" step="0.01" min={0} value={c.express} placeholder={c.standard} onChange={(e) => setCell(zone, i, { express: e.target.value })} />
                    </div>
                  </td>
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center gap-3 mt-4">
          <Button onClick={save} disabled={busy}>{busy ? "..." : "ტარიფების შენახვა"}</Button>
          {status && <span className={`text-sm ${status.ok ? "text-green-700" : "text-red-600"}`}>{status.text}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
