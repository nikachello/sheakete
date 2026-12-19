"use client";

import { useState } from "react";
import { saveCourierAction } from "@/actions/admin/remittances-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeaderRow } from "@/components/ui/card";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus } from "lucide-react";
import { toast } from "sonner";

type Courier = { id: string; name: string; active: boolean; isDefault: boolean; deductsFees: boolean };
type Draft = Omit<Courier, "id"> & { id?: string };

function Row({ initial, onDone }: { initial: Draft; onDone?: () => void }) {
  const [c, setC] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const dirty = JSON.stringify(c) !== JSON.stringify(initial);

  const save = async () => {
    setState("saving");
    const res = await saveCourierAction(c).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    if (!res.success) { setState("idle"); toast.error(res.error); return; }
    setState("saved");
    toast.success("კურიერი შენახულია");
    onDone?.();
  };

  return (
    <TableRow>
      <TableCell><Input value={c.name} aria-label="სახელი" onChange={(e) => { setC({ ...c, name: e.target.value }); setState("idle"); }} /></TableCell>
      <TableCell className="text-center">
        <input type="checkbox" className="size-4 accent-zinc-900" aria-label="საფასურს აკლებს" checked={c.deductsFees} onChange={(e) => { setC({ ...c, deductsFees: e.target.checked }); setState("idle"); }} />
      </TableCell>
      <TableCell className="text-center">
        <input type="checkbox" className="size-4 accent-zinc-900" aria-label="აქტიური" checked={c.active} disabled={initial.isDefault} onChange={(e) => { setC({ ...c, active: e.target.checked }); setState("idle"); }} />
      </TableCell>
      <TableCell className="text-center">
        <input type="radio" className="size-4 accent-zinc-900" aria-label="ძირითადი" checked={c.isDefault} disabled={initial.isDefault}
          onChange={() => { setC({ ...c, isDefault: true, active: true }); setState("idle"); }} />
      </TableCell>
      <TableCell className="w-28 text-right">
        {(dirty || !initial.id) && (
          <Button size="sm" onClick={save} loading={state === "saving"} disabled={!c.name.trim()}>შენახვა</Button>
        )}
      </TableCell>
    </TableRow>
  );
}

export function CouriersCard({ couriers }: { couriers: Courier[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <CardHeaderRow
        title="კურიერები"
        description="გაგზავნისას შეკვეთა ძირითად კურიერს ენიჭება. „საფასურს აკლებს“: კურიერი საფასურს ჩარიცხვიდან აკლებს და არა ცალკე ინვოისით. ტარიფები და ადგილები ძირითად კურიერს ეკუთვნის."
        actions={!adding && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus />კურიერის დამატება</Button>}
      />
      <TableBox className="border-t border-zinc-200">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>სახელი</TableHead>
              <TableHead className="text-center">საფასურს აკლებს</TableHead>
              <TableHead className="text-center">აქტიური</TableHead>
              <TableHead className="text-center">ძირითადი</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {couriers.map((c) => <Row key={`${c.id}:${c.isDefault}:${c.name}`} initial={c} />)}
            {adding && (
              <Row initial={{ name: "", active: true, isDefault: false, deductsFees: true }} onDone={() => setAdding(false)} />
            )}
          </TableBody>
        </Table>
      </TableBox>
    </Card>
  );
}
