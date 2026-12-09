"use client";

import { useState } from "react";
import { saveCourierAction } from "@/actions/admin/remittances-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Courier = { id: string; name: string; active: boolean; isDefault: boolean; deductsFees: boolean };
type Draft = Omit<Courier, "id"> & { id?: string };

function Row({ initial, onDone }: { initial: Draft; onDone?: () => void }) {
  const [c, setC] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const dirty = JSON.stringify(c) !== JSON.stringify(initial);

  const save = async () => {
    setState("saving");
    setError("");
    const res = await saveCourierAction(c).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    if (!res.success) { setState("idle"); return setError(res.error); }
    setState("saved");
    onDone?.();
  };

  return (
    <tr className="border-b last:border-0 align-top">
      <td className="p-2"><Input className="h-8" value={c.name} onChange={(e) => { setC({ ...c, name: e.target.value }); setState("idle"); }} /></td>
      <td className="p-2 text-center">
        <input type="checkbox" checked={c.deductsFees} onChange={(e) => { setC({ ...c, deductsFees: e.target.checked }); setState("idle"); }} />
      </td>
      <td className="p-2 text-center">
        <input type="checkbox" checked={c.active} disabled={initial.isDefault} onChange={(e) => { setC({ ...c, active: e.target.checked }); setState("idle"); }} />
      </td>
      <td className="p-2 text-center">
        <input type="radio" checked={c.isDefault} disabled={initial.isDefault}
          onChange={() => { setC({ ...c, isDefault: true, active: true }); setState("idle"); }} />
      </td>
      <td className="p-2 w-32">
        {(dirty || !initial.id) && (
          <Button size="sm" onClick={save} disabled={state === "saving" || !c.name.trim()}>{state === "saving" ? "..." : "შენახვა"}</Button>
        )}
        {state === "saved" && !dirty && <span className="text-xs text-green-700">შენახულია</span>}
        {error && <div className="text-xs text-red-600">{error}</div>}
      </td>
    </tr>
  );
}

export function CouriersCard({ couriers }: { couriers: Courier[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <CardHeader><CardTitle>კურიერები</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-zinc-600">
          გაგზავნისას შეკვეთა ძირითად კურიერს ენიჭება (სხვა კურიერის არჩევა შეკვეთის რედაქტირებიდან, თუ ერთზე მეტია).
          „საფასურს აკლებს“ — ჩარიცხვის ფორმის ნაგულისხმევი: კურიერი საფასურს ჩარიცხვიდან აკლებს თუ ცალკე ინვოისით გიგზავნით.
          ტარიფები და ადგილები ზემოთ ძირითად კურიერს ეკუთვნის.
        </p>
        <table className="w-full">
          <thead className="text-xs text-zinc-500 text-left">
            <tr>
              <th className="p-2">სახელი</th>
              <th className="p-2 text-center">საფასურს აკლებს</th>
              <th className="p-2 text-center">აქტიური</th>
              <th className="p-2 text-center">ძირითადი</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {couriers.map((c) => <Row key={`${c.id}:${c.isDefault}:${c.name}`} initial={c} />)}
            {adding && (
              <Row initial={{ name: "", active: true, isDefault: false, deductsFees: true }} onDone={() => setAdding(false)} />
            )}
          </tbody>
        </table>
        {!adding && <Button size="sm" variant="outline" onClick={() => setAdding(true)}>+ კურიერის დამატება</Button>}
      </CardContent>
    </Card>
  );
}
