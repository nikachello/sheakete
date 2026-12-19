"use client";

import { useState } from "react";
import { dateInputValue } from "@/lib/time";
import { editSettlement, recordSettlement, removeSettlement } from "@/actions/admin/remittances-actions";
import type { CourierAccount, SettlementView } from "@/services/couriers/settlement.service";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableBox, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Field, CheckboxLabel } from "@/components/admin/ui/field";
import { EmptyState } from "@/components/admin/ui/page";
import { useConfirm } from "@/components/admin/ui/confirm";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/format-date";
import { courierDebt, courierDebtLabel } from "@/lib/courier-account";

const money = formatMoney;
const date = (d: Date | string) => formatDate(d);
const num = (s: string) => Number(s.trim().replace(",", "."));

export function CourierAccounts({ accounts, settlements }: { accounts: CourierAccount[]; settlements: SettlementView[] }) {
  const several = accounts.length > 1;
  return (
    <>
      {accounts.filter((a) => a.courier.active || Math.abs(a.balance.balance) > 0.004).map((a) => (
        <AccountCard key={a.courier.id} a={a} showName={several} />
      ))}
      <SettlementHistory settlements={settlements} showCourier={several} accounts={accounts} />
    </>
  );
}

function AccountCard({ a, showName }: { a: CourierAccount; showName: boolean }) {
  const { balance: b } = a;
  const owes = courierDebt(b.balance);
  const unsettledNet = a.unsettled.reduce((s, o) => s + o.net, 0);

  return (
    <Card>
      <CardHeaderRow
        title={showName ? a.courier.name : "ბალანსი"}
        actions={<><PayCourierDialog a={a} /><TransferDialog a={a} /></>}
      />
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-stat font-bold tabular-nums">{money(Math.abs(b.balance))}</span>
          {owes === "owesUs" && <Badge tone="warning">{courierDebtLabel(b.balance)}</Badge>}
          {owes === "weOwe" && <Badge tone="info">{courierDebtLabel(b.balance)} (მაგ. მისი ინვოისი)</Badge>}
          {owes === "even" && <Badge tone="success">ანგარიში სწორია</Badge>}
        </div>

        <dl className="grid gap-px overflow-hidden rounded-lg border border-zinc-200 bg-zinc-200 sm:grid-cols-4">
          <Stat label="აიღო მომხმარებლებისგან" value={money(b.collected)} />
          <Stat label="მისი საფასური (მიტანა, უარი, დაბრუნება)" value={money(-b.charges)} />
          <Stat label="ჩაგვირიცხა" value={money(-b.received)} />
          <Stat label="ჩვენ გადავუხადეთ" value={money(b.paid)} />
        </dl>

        <p className="text-zinc-600">
          {a.unsettled.length > 0
            ? <>დაუსრულებელი შეკვეთები: <b>{a.unsettled.length}</b> (საფასურის გამოკლებით {money(unsettledNet)}).</>
            : "ყველა შეკვეთა შეყვანილია ჩარიცხვებში."}
          {a.inTransit.count > 0 && <> გზაშია {a.inTransit.count} ამანათი ({money(a.inTransit.value)} ასაღები).</>}
        </p>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white px-3 py-2">
      <dt className="text-caption text-zinc-500">{label}</dt>
      <dd className="mt-0.5 tabular-nums">{value}</dd>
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
    // Never offer a negative transfer: when fees exceed the cash, the field starts empty.
    const expected = expectedFor(all, a.courier.deductsFees);
    setAmount(expected > 0 ? String(expected) : "");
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
        <DialogContent className="sm:max-w-[720px]">
          <DialogHeader>
            <DialogTitle>ჩარიცხვა კურიერისგან</DialogTitle>
            <DialogDescription>
              მონიშნეთ შეკვეთები, რომლებსაც ეს ჩარიცხვა ფარავს (კურიერის ამონაწერის მიხედვით) და ჩაწერეთ ბანკში რეალურად შემოსული თანხა.
            </DialogDescription>
          </DialogHeader>

          <div>
            <CheckboxLabel checked={feesDeducted} onChange={(e) => setFeesDeducted(e.target.checked)}>
              კურიერმა თავისი საფასური ამ ჩარიცხვიდან გამოაკლო
            </CheckboxLabel>
            <p className="ml-6 text-caption text-zinc-500">თუ არა, საფასურს ცალკე ინვოისით იხდით.</p>
          </div>

          {a.unsettled.length > 0 ? (
            <TableBox className="max-h-72 rounded-lg border border-zinc-200">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8 pr-0">
                      <input type="checkbox" className="size-4 accent-zinc-900 align-middle" aria-label="ყველას მონიშვნა"
                        checked={picked.size === a.unsettled.length}
                        onChange={(e) => setPicked(e.target.checked ? new Set(a.unsettled.map((o) => o.id)) : new Set())} />
                    </TableHead>
                    <TableHead>მომხმარებელი</TableHead>
                    <TableHead>სტატუსი</TableHead>
                    <TableHead numeric>უნდა ჩაირიცხოს</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {a.unsettled.map((o) => {
                    const v = feesDeducted ? o.net : o.gross;
                    return (
                      <TableRow key={o.id} className="cursor-pointer" onClick={() => toggle(o.id)}>
                        <TableCell className="pr-0"><input type="checkbox" className="size-4 accent-zinc-900 align-middle" checked={picked.has(o.id)} readOnly /></TableCell>
                        <TableCell>{o.customerName} <span className="text-zinc-500">{o.productTitle}</span></TableCell>
                        <TableCell className="text-zinc-600">{STAGE_LABELS[o.status]}</TableCell>
                        <TableCell numeric className={v < 0 ? "text-red-700" : undefined}>{money(v)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableBox>
          ) : (
            <p className="text-zinc-500">დაუსრულებელი შეკვეთა არ არის. თანხა მაინც შეგიძლიათ ჩაწეროთ (მაგ. ძველი ვალი).</p>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="შემოვიდა ბანკში, ₾">
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-right tabular-nums" />
            </Field>
            <Field label="თარიღი">
              <Input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
            <Field label="ბანკის რეფერენსი">
              <Input value={ref} onChange={(e) => setRef(e.target.value)} />
            </Field>
            <Field label="შენიშვნა">
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2.5 tabular-nums">
            <span>მოსალოდნელი ({picked.size} შეკვეთა): <b>{money(expected)}</b></span>
            {picked.size > 0 && Math.abs(gap) > 0.004 && (
              <span className={gap < 0 ? "text-red-700" : "text-blue-700"}>
                სხვაობა {gap > 0 ? "+" : ""}{money(gap)} {gap < 0 ? "(ნაკლები ჩაირიცხა, გადაამოწმეთ)" : "(მეტი ჩაირიცხა)"}
              </span>
            )}
            {picked.size > 0 && Math.abs(gap) <= 0.004 && <Badge tone="success">ემთხვევა</Badge>}
          </div>

          {error && <p className="text-red-700">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} loading={busy} disabled={!(num(amount) > 0)}>შენახვა</Button>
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
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>გადახდა კურიერს</DialogTitle>
            <DialogDescription>
              კურიერის ინვოისი (მიტანის ან უარის საფასური), რომელსაც კომპანიის ანგარიშიდან იხდით.
              ეს ხარჯი არ არის: საფასური უკვე აღრიცხულია შეკვეთებზე, ეს მხოლოდ ვალს ფარავს.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="თანხა, ₾">
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-right tabular-nums" />
            </Field>
            <Field label="თარიღი">
              <Input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
            <Field label="ინვოისი / რეფერენსი">
              <Input value={ref} onChange={(e) => setRef(e.target.value)} />
            </Field>
            <Field label="შენიშვნა">
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
          {error && <p className="text-red-700">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} loading={busy} disabled={!(num(amount) > 0)}>შენახვა</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type SettledOrder = SettlementView["orders"][number];
type PickOrder = Pick<SettledOrder, "id" | "customerName" | "productTitle" | "status" | "net" | "gross">;

function SettlementHistory({ settlements, showCourier, accounts }: {
  settlements: SettlementView[]; showCourier: boolean; accounts: CourierAccount[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = settlements.find((s) => s.id === openId) ?? null;
  const unsettledFor = (courierId: string | null) =>
    accounts.find((a) => a.courier.id === courierId)?.unsettled ?? [];

  return (
    <Card className="overflow-hidden">
      <CardHeaderRow title="ისტორია" description="დააჭირეთ ჩანაწერს შეკვეთების სანახავად ან შესასწორებლად." />
      {settlements.length === 0 ? (
        <CardContent><EmptyState>ჩანაწერები ჯერ არ არის.</EmptyState></CardContent>
      ) : (
        <TableBox className="max-h-[calc(100dvh-8rem)] border-t border-zinc-200">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead stickyLeft>თარიღი</TableHead>
                {showCourier && <TableHead>კურიერი</TableHead>}
                <TableHead>ტიპი</TableHead>
                <TableHead numeric>თანხა</TableHead>
                <TableHead numeric>მოსალოდნელი</TableHead>
                <TableHead numeric>სხვაობა</TableHead>
                <TableHead numeric>შეკვეთები</TableHead>
                <TableHead>რეფერენსი</TableHead>
                <TableHead><span className="sr-only">გახსნა</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {settlements.map((s) => (
                <TableRow key={s.id} className="cursor-pointer" onClick={() => setOpenId(s.id)}>
                  <TableCell stickyLeft>{date(s.dateReceived)}</TableCell>
                  {showCourier && <TableCell>{s.courier?.name ?? <span className="text-zinc-400">—</span>}</TableCell>}
                  <TableCell>
                    {s.direction === "FROM_COURIER" ? "ჩარიცხვა" : "გადახდა"}
                    {s.direction === "FROM_COURIER" && !s.feesDeducted && <span className="text-zinc-500"> (სრული)</span>}
                  </TableCell>
                  <TableCell numeric className="font-bold">{money(s.totalAmount)}</TableCell>
                  <TableCell numeric className="text-zinc-600">{s.expected != null ? money(s.expected) : <span className="text-zinc-400">—</span>}</TableCell>
                  <TableCell numeric className={s.gap == null || Math.abs(s.gap) < 0.005 ? "text-zinc-400" : s.gap < 0 ? "text-red-700" : "text-blue-700"}>
                    {s.gap == null ? "—" : Math.abs(s.gap) < 0.005 ? money(0) : `${s.gap > 0 ? "+" : ""}${money(s.gap)}`}
                  </TableCell>
                  <TableCell numeric>{s.orders.length || <span className="text-zinc-400">—</span>}</TableCell>
                  <TableCell className="max-w-[240px] truncate text-zinc-600" title={[s.bankReference, s.notes].filter(Boolean).join(" · ")}>
                    {[s.bankReference, s.notes].filter(Boolean).join(" · ") || <span className="text-zinc-400">—</span>}
                  </TableCell>
                  <TableCell className="w-px py-0 pr-1.5 text-right">
                    <Button size="icon-sm" variant="ghost" title="გახსნა" aria-label="გახსნა"
                      onClick={(e) => { e.stopPropagation(); setOpenId(s.id); }}>
                      <ChevronRight />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableBox>
      )}
      {opened && (
        <SettlementDialog
          key={opened.id}
          s={opened}
          available={unsettledFor(opened.courierId)}
          onClose={() => setOpenId(null)}
        />
      )}
    </Card>
  );
}

/** One recorded transfer or payment: its orders, and every field editable. */
function SettlementDialog({ s, available, onClose }: { s: SettlementView; available: PickOrder[]; onClose: () => void }) {
  const from = s.direction === "FROM_COURIER";
  const confirm = useConfirm();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(s.orders.map((o) => o.id)));
  const [feesDeducted, setFeesDeducted] = useState(s.feesDeducted);
  const [amount, setAmount] = useState(String(s.totalAmount));
  const [when, setWhen] = useState(dateInputValue(new Date(s.dateReceived)));
  const [ref, setRef] = useState(s.bankReference ?? "");
  const [notes, setNotes] = useState(s.notes ?? "");
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState("");

  const rows: PickOrder[] = [...s.orders, ...available.filter((o) => showAll || picked.has(o.id))];
  const value = (o: PickOrder) => (feesDeducted ? o.net : o.gross);
  const expected = Math.round(rows.filter((o) => picked.has(o.id)).reduce((t, o) => t + value(o), 0) * 100) / 100;
  const gap = Number.isFinite(num(amount)) ? Math.round((num(amount) - expected) * 100) / 100 : 0;
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setPicked(next);
  };

  const save = async () => {
    setBusy("save");
    setError("");
    const res = await editSettlement({
      id: s.id, amount: num(amount), date: when, feesDeducted, bankReference: ref, notes, orderIds: [...picked],
    }).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(null);
    if (!res.success) return setError(res.error);
    toast.success("ჩანაწერი შენახულია");
    onClose();
  };

  const remove = async () => {
    const ok = await confirm({
      title: "ჩანაწერის წაშლა?",
      description: `ჩანაწერი (${money(s.totalAmount)}) და მისი ბანკის ჩანაწერი წაიშლება, შეკვეთები ისევ დაუსრულებელი გახდება.`,
      confirmLabel: "წაშლა",
      destructive: true,
    });
    if (!ok) return;
    setBusy("delete");
    const res = await removeSettlement(s.id).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(null);
    if (!res.success) return setError(res.error);
    toast.success("ჩანაწერი წაიშალა");
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={from ? "sm:max-w-[720px]" : "sm:max-w-[480px]"}>
        <DialogHeader>
          <DialogTitle>
            {from ? "ჩარიცხვა კურიერისგან" : "გადახდა კურიერს"}{s.courier?.name ? `: ${s.courier.name}` : ""}
          </DialogTitle>
          <DialogDescription>
            {date(s.dateReceived)}, {money(s.totalAmount)}{from && ` · ${s.orders.length} შეკვეთა`}
          </DialogDescription>
        </DialogHeader>

        {from && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CheckboxLabel checked={feesDeducted} onChange={(e) => setFeesDeducted(e.target.checked)}>
                კურიერმა თავისი საფასური ამ ჩარიცხვიდან გამოაკლო
              </CheckboxLabel>
              {available.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "დაუსრულებლების დამალვა" : `დაუსრულებელი შეკვეთის დამატება (${available.length})`}
                </Button>
              )}
            </div>

            {rows.length > 0 ? (
              <TableBox className="max-h-80 rounded-lg border border-zinc-200">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8 pr-0"><span className="sr-only">მონიშვნა</span></TableHead>
                      <TableHead>მომხმარებელი</TableHead>
                      <TableHead>პროდუქტი</TableHead>
                      <TableHead>სტატუსი</TableHead>
                      <TableHead numeric>უნდა ჩაირიცხოს</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((o, i) => {
                      const v = value(o);
                      const fresh = i >= s.orders.length;
                      return (
                        <TableRow key={o.id} className="cursor-pointer" onClick={() => toggle(o.id)}>
                          <TableCell className="pr-0">
                            <input type="checkbox" className="size-4 accent-zinc-900 align-middle" aria-label={o.customerName}
                              checked={picked.has(o.id)} readOnly />
                          </TableCell>
                          <TableCell>
                            {o.customerName}
                            {fresh && <span className="ml-1.5 text-caption text-zinc-500">დაუსრულებელი</span>}
                          </TableCell>
                          <TableCell className="max-w-[200px] truncate text-zinc-600">{o.productTitle ?? "—"}</TableCell>
                          <TableCell className="text-zinc-600">{STAGE_LABELS[o.status as keyof typeof STAGE_LABELS] ?? o.status}</TableCell>
                          <TableCell numeric className={v < 0 ? "text-red-700" : undefined}>{money(v)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableBox>
            ) : (
              <p className="text-zinc-500">ეს ჩარიცხვა შეკვეთებზე არ არის მიბმული.</p>
            )}
          </>
        )}

        <div className={from ? "grid gap-3 sm:grid-cols-4" : "grid grid-cols-2 gap-3"}>
          <Field label={from ? "შემოვიდა ბანკში, ₾" : "თანხა, ₾"}>
            <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-right tabular-nums" />
          </Field>
          <Field label="თარიღი">
            <Input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <Field label={from ? "ბანკის რეფერენსი" : "ინვოისი / რეფერენსი"}>
            <Input value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          <Field label="შენიშვნა">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>

        {from && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2.5 tabular-nums">
            <span>მოსალოდნელი ({picked.size} შეკვეთა): <b>{money(expected)}</b></span>
            {picked.size > 0 && Math.abs(gap) > 0.004 && (
              <span className={gap < 0 ? "text-red-700" : "text-blue-700"}>
                სხვაობა {gap > 0 ? "+" : ""}{money(gap)}
              </span>
            )}
            {picked.size > 0 && Math.abs(gap) <= 0.004 && <Badge tone="success">ემთხვევა</Badge>}
          </div>
        )}

        {error && <p className="text-red-700">{error}</p>}
        <DialogFooter className="sm:justify-between">
          <Button variant="destructive-ghost" onClick={remove} loading={busy === "delete"} disabled={busy != null}>წაშლა</Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onClose} disabled={busy != null}>დახურვა</Button>
            <Button onClick={save} loading={busy === "save"} disabled={busy != null || !(num(amount) > 0) || !when}>შენახვა</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
