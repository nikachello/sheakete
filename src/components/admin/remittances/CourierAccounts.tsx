"use client";

import { useState } from "react";
import { dateInputValue } from "@/lib/time";
import { recordSettlement, removeSettlement } from "@/actions/admin/remittances-actions";
import type { CourierAccount, SettlementView } from "@/services/couriers/settlement.service";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";

const money = formatMoney;
const date = (d: Date | string) => new Date(d).toLocaleDateString("ka-GE");
const num = (s: string) => Number(s.trim().replace(",", "."));

export function CourierAccounts({ accounts, settlements }: { accounts: CourierAccount[]; settlements: SettlementView[] }) {
  const several = accounts.length > 1;
  return (
    <>
      <h1 className="text-3xl font-bold">კურიერთან ანგარიშსწორება</h1>
      {accounts.filter((a) => a.courier.active || Math.abs(a.balance.balance) > 0.004).map((a) => (
        <AccountCard key={a.courier.id} a={a} showName={several} />
      ))}
      <SettlementHistory settlements={settlements} showCourier={several} />
    </>
  );
}

function AccountCard({ a, showName }: { a: CourierAccount; showName: boolean }) {
  const { balance: b } = a;
  const owes = b.balance > 0.004 ? "owesUs" : b.balance < -0.004 ? "weOwe" : "even";
  const unsettledNet = a.unsettled.reduce((s, o) => s + o.net, 0);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span>{showName ? a.courier.name : "ბალანსი"}</span>
          <div className="flex gap-2">
            <TransferDialog a={a} />
            <PayCourierDialog a={a} />
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className={`text-3xl font-bold ${owes === "owesUs" ? "text-amber-700" : owes === "weOwe" ? "text-blue-700" : "text-green-700"}`}>
            {owes === "even" ? "✓ ანგარიში სწორია" : money(Math.abs(b.balance))}
          </div>
          <div className="text-sm text-zinc-600">
            {owes === "owesUs" && "კურიერს გვმართებს"}
            {owes === "weOwe" && "ჩვენ გვმართებს კურიერის (მაგ. ინვოისი)"}
          </div>
        </div>

        <div className="grid gap-2 text-sm sm:grid-cols-4">
          <Stat label="აიღო მომხმარებლებისგან" value={`+ ${money(b.collected)}`} />
          <Stat label="მისი საფასური (მიტანა, უარი, დაბრუნება)" value={`− ${money(b.charges)}`} />
          <Stat label="ჩაგვირიცხა" value={`− ${money(b.received)}`} />
          <Stat label="ჩვენ გადავუხადეთ" value={`+ ${money(b.paid)}`} />
        </div>

        <div className="text-sm text-zinc-600">
          {a.unsettled.length > 0
            ? <>დაუსრულებელი შეკვეთები: <b>{a.unsettled.length}</b> (საფასურის გამოკლებით {money(unsettledNet)})</>
            : "ყველა შეკვეთა შეყვანილია ჩარიცხვებში."}
          {a.inTransit.count > 0 && <> · გზაშია {a.inTransit.count} ამანათი ({money(a.inTransit.value)} ასაღები)</>}
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-2">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

/** A transfer from the courier: tick the orders it covers, enter what actually arrived. */
function TransferDialog({ a }: { a: CourierAccount }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [feesDeducted, setFeesDeducted] = useState(a.courier.deductsFees);
  const [amount, setAmount] = useState("");
  const [when, setWhen] = useState("");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const expectedFor = (ids: Set<string>, deducted: boolean) =>
    Math.round(a.unsettled.filter((o) => ids.has(o.id)).reduce((s, o) => s + (deducted ? o.net : o.gross), 0) * 100) / 100;

  const openDialog = () => {
    const all = new Set(a.unsettled.map((o) => o.id));
    setPicked(all);
    setFeesDeducted(a.courier.deductsFees);
    setAmount(String(expectedFor(all, a.courier.deductsFees)));
    setWhen(dateInputValue());
    setRef("");
    setNotes("");
    setError("");
    setOpen(true);
  };

  const expected = expectedFor(picked, feesDeducted);
  const gap = Number.isFinite(num(amount)) ? Math.round((num(amount) - expected) * 100) / 100 : 0;

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setPicked(next);
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    const res = await recordSettlement({
      courierId: a.courier.id, direction: "FROM_COURIER", amount: num(amount), date: when,
      feesDeducted, bankReference: ref, notes, orderIds: [...picked],
    }).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    setOpen(false);
  };

  return (
    <>
      <Button size="sm" onClick={openDialog}>ჩარიცხვის მიღება</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>ჩარიცხვა კურიერისგან</DialogTitle>
            <DialogDescription>
              მონიშნეთ შეკვეთები, რომლებსაც ეს ჩარიცხვა ფარავს (კურიერის ამონაწერის მიხედვით) და ჩაწერეთ ბანკში რეალურად შემოსული თანხა.
            </DialogDescription>
          </DialogHeader>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={feesDeducted} onChange={(e) => setFeesDeducted(e.target.checked)} />
            კურიერმა თავისი საფასური ამ ჩარიცხვიდან გამოაკლო
            <span className="text-zinc-500">(თუ არა — საფასურს ცალკე ინვოისით იხდით)</span>
          </label>

          {a.unsettled.length > 0 ? (
            <div className="max-h-72 overflow-y-auto rounded border">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-xs text-zinc-500 sticky top-0">
                  <tr>
                    <th className="p-2 w-8">
                      <input type="checkbox" checked={picked.size === a.unsettled.length}
                        onChange={(e) => setPicked(e.target.checked ? new Set(a.unsettled.map((o) => o.id)) : new Set())} />
                    </th>
                    <th className="p-2">მომხმარებელი</th>
                    <th className="p-2">სტატუსი</th>
                    <th className="p-2 text-right">უნდა ჩაირიცხოს</th>
                  </tr>
                </thead>
                <tbody>
                  {a.unsettled.map((o) => {
                    const v = feesDeducted ? o.net : o.gross;
                    return (
                      <tr key={o.id} className="border-t cursor-pointer hover:bg-zinc-50" onClick={() => toggle(o.id)}>
                        <td className="p-2"><input type="checkbox" checked={picked.has(o.id)} readOnly /></td>
                        <td className="p-2">{o.customerName} <span className="text-xs text-zinc-500">{o.productTitle}</span></td>
                        <td className="p-2 text-xs">{STAGE_LABELS[o.status]}</td>
                        <td className={`p-2 text-right ${v < 0 ? "text-red-600" : ""}`}>{money(v)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">დაუსრულებელი შეკვეთა არ არის — თანხა მაინც შეგიძლიათ ჩაწეროთ (მაგ. ძველი ვალი).</p>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-xs">შემოვიდა ბანკში (₾)</Label>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">თარიღი</Label>
              <Input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">ბანკის რეფერენსი</Label>
              <Input value={ref} onChange={(e) => setRef(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">შენიშვნა</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          <div className="rounded-md bg-zinc-50 p-3 text-sm">
            მოსალოდნელი ({picked.size} შეკვეთა): <b>{money(expected)}</b>
            {picked.size > 0 && Math.abs(gap) > 0.004 && (
              <span className={gap < 0 ? "text-red-600" : "text-blue-700"}>
                {" "}· სხვაობა {gap > 0 ? "+" : ""}{money(gap)} {gap < 0 ? "(ნაკლები ჩაირიცხა — გადაამოწმეთ)" : "(მეტი ჩაირიცხა)"}
              </span>
            )}
            {picked.size > 0 && Math.abs(gap) <= 0.004 && <span className="text-green-700"> · ✓ ემთხვევა</span>}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} disabled={busy || !(num(amount) > 0)}>{busy ? "..." : "შენახვა"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** We pay the courier: an invoice for delivery / refusal fees, or settling a negative balance. */
function PayCourierDialog({ a }: { a: CourierAccount }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [when, setWhen] = useState("");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const openDialog = () => {
    setAmount(a.balance.balance < 0 ? String(-a.balance.balance) : "");
    setWhen(dateInputValue());
    setRef("");
    setNotes("");
    setError("");
    setOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    const res = await recordSettlement({
      courierId: a.courier.id, direction: "TO_COURIER", amount: num(amount), date: when,
      feesDeducted: false, bankReference: ref, notes, orderIds: [],
    }).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    setOpen(false);
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={openDialog}>კურიერისთვის გადახდა</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>გადახდა კურიერს</DialogTitle>
            <DialogDescription>
              კურიერის ინვოისი (მიტანის / უარის საფასური), რომელსაც კომპანიის ანგარიშიდან იხდით.
              ეს ხარჯი არ არის — საფასური უკვე აღრიცხულია შეკვეთებზე; ეს მხოლოდ ვალს ფარავს.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">თანხა (₾)</Label>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">თარიღი</Label>
              <Input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">ინვოისი / რეფერენსი</Label>
              <Input value={ref} onChange={(e) => setRef(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">შენიშვნა</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} disabled={busy || !(num(amount) > 0)}>{busy ? "..." : "შენახვა"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SettlementHistory({ settlements, showCourier }: { settlements: SettlementView[]; showCourier: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const remove = async (s: SettlementView) => {
    if (!window.confirm(`ჩანაწერი (${money(s.totalAmount)}) და მისი ბანკის ჩანაწერი წაიშლება, შეკვეთები ისევ დაუსრულებელი გახდება. გავაგრძელოთ?`)) return;
    setBusy(s.id);
    setError("");
    const res = await removeSettlement(s.id).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(null);
    if (!res.success) setError(res.error);
  };

  return (
    <Card>
      <CardHeader><CardTitle>ისტორია</CardTitle></CardHeader>
      <CardContent>
        {settlements.length === 0 ? (
          <p className="text-sm text-zinc-500">ჯერ არაფერი.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-zinc-500">
                <tr>
                  <th className="py-2 pr-2">თარიღი</th>
                  {showCourier && <th className="py-2 pr-2">კურიერი</th>}
                  <th className="py-2 pr-2">ტიპი</th>
                  <th className="py-2 pr-2 text-right">თანხა</th>
                  <th className="py-2 pr-2 text-right">მოსალოდნელი</th>
                  <th className="py-2 pr-2 text-right">სხვაობა</th>
                  <th className="py-2 pr-2">შეკვ.</th>
                  <th className="py-2 pr-2">რეფერენსი</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {settlements.map((s) => (
                  <tr key={s.id} className="border-t">
                    <td className="py-2 pr-2">{date(s.dateReceived)}</td>
                    {showCourier && <td className="py-2 pr-2">{s.courier?.name ?? "—"}</td>}
                    <td className="py-2 pr-2">
                      {s.direction === "FROM_COURIER" ? "⬇ ჩარიცხვა" : "⬆ გადახდა"}
                      {s.direction === "FROM_COURIER" && !s.feesDeducted && <span className="text-xs text-zinc-500"> (სრული)</span>}
                    </td>
                    <td className="py-2 pr-2 text-right font-medium">{money(s.totalAmount)}</td>
                    <td className="py-2 pr-2 text-right text-zinc-600">{s.expected != null ? money(s.expected) : "—"}</td>
                    <td className={`py-2 pr-2 text-right ${s.gap == null || Math.abs(s.gap) < 0.005 ? "text-zinc-400" : s.gap < 0 ? "text-red-600 font-medium" : "text-blue-700"}`}>
                      {s.gap == null ? "—" : Math.abs(s.gap) < 0.005 ? "✓" : `${s.gap > 0 ? "+" : ""}${money(s.gap)}`}
                    </td>
                    <td className="py-2 pr-2">{s.orders.length || "—"}</td>
                    <td className="py-2 pr-2 text-xs text-zinc-600">{[s.bankReference, s.notes].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="py-2 text-right">
                      <Button size="sm" variant="ghost" className="text-red-600" disabled={busy === s.id} onClick={() => remove(s)}>წაშლა</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
      </CardContent>
    </Card>
  );
}
