"use client";

import { useState } from "react";
import { dateInputValue } from "@/lib/time";
import { MoreHorizontal, Plus, Trash2 } from "lucide-react";
import {
  addPurchasePayment,
  deletePurchaseAction,
  deletePurchasePayment,
  receivePurchaseAction,
  setPurchaseInTransit,
  undoReceiveAction,
} from "@/actions/admin/purchases-actions";
import type { PurchaseView } from "@/services/purchases/purchase.service";
import type { CostKind } from "@/lib/purchases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Table, TableBody, TableBox, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, NativeSelect } from "@/components/admin/ui/field";
import { PageHeader, EmptyState } from "@/components/admin/ui/page";
import { Stat, StatGrid } from "@/components/admin/ui/stat";
import { useConfirm } from "@/components/admin/ui/confirm";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { COST_LABELS, MODE_LABELS, PurchaseFormDialog, type ProductOption } from "./PurchaseFormDialog";
import { formatMoney } from "@/lib/money";

const money = formatMoney;
const date = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("ka-GE") : "—");

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  ORDERED: { label: "შეკვეთილია", tone: "neutral" },
  IN_TRANSIT: { label: "გზაშია", tone: "info" },
  RECEIVED: { label: "მიღებულია", tone: "success" },
  CANCELLED: { label: "გაუქმებული", tone: "critical" },
};

type Props = {
  purchases: PurchaseView[];
  products: ProductOption[];
  weights: Record<string, number>;
  defaultUnitWeightKg: number;
};

export function PurchasesView({ purchases, products, weights, defaultUnitWeightKg }: Props) {
  const open = purchases.filter((p) => p.status === "ORDERED" || p.status === "IN_TRANSIT");
  const inTransitValue = open.reduce((s, p) => s + p.totals.total, 0);
  const unpaid = purchases.reduce((s, p) => s + Math.max(0, p.totals.outstanding), 0);
  const formProps = { products, weights, defaultUnitWeightKg };

  return (
    <>
      <PageHeader
        title="შესყიდვები"
        actions={<PurchaseFormDialog purchase={null} {...formProps}
          trigger={(o) => <Button onClick={o}><Plus /> ახალი შესყიდვა</Button>} />}
      />

      <StatGrid columns={2}>
        <Stat label="გზაში / შეკვეთილი" value={money(inTransitValue)} hint={`${open.length} შესყიდვა, ჯერ არ არის მარაგში`} />
        <Stat label="გადასახდელი" value={money(unpaid)} hint="ჯამს მინუს გადახდილი, ყველა შესყიდვაზე" tone={unpaid > 0 ? "warning" : "default"} />
      </StatGrid>

      {purchases.length === 0 && (
        <Card><CardContent className="pt-4">
          <EmptyState>შესყიდვები ჯერ არ არის. მიღებისას მარაგი და თვითღირებულება ავტომატურად განახლდება.</EmptyState>
        </CardContent></Card>
      )}

      {purchases.map((p) => <PurchaseCard key={p.id} p={p} {...formProps} />)}
    </>
  );
}

function PurchaseCard({ p, ...formProps }: { p: PurchaseView } & Omit<Props, "purchases">) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isOpen = p.status === "ORDERED" || p.status === "IN_TRANSIT";
  const status = STATUS[p.status];

  const confirm = useConfirm();
  const [menu, setMenu] = useState(false);

  const act = async (fn: () => Promise<{ success: boolean; error?: string }>, ask?: { title: string; description: string; confirmLabel: string }) => {
    setMenu(false);
    if (ask && !(await confirm(ask))) return;
    setBusy(true);
    setError("");
    const res = await fn().catch(() => ({ success: false, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) setError(res.error ?? "შეცდომა");
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 pt-4 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-heading font-bold">{p.supplier || "მომწოდებელი არ არის მითითებული"}</span>
            <span className="text-zinc-500">{MODE_LABELS[p.shippingMode]}</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <div className="mt-0.5 text-caption text-zinc-500">
            შეკვეთილი {date(p.orderedAt)}
            {p.status === "RECEIVED" ? ` · მიღებული ${date(p.receivedAt)}` : p.expectedAt ? ` · მოსალოდნელი ${date(p.expectedAt)}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isOpen && (
            <PurchaseFormDialog purchase={p} {...formProps}
              trigger={(o) => <Button size="sm" variant="outline" onClick={o} disabled={busy}>რედაქტირება</Button>} />
          )}
          <PaymentsDialog p={p} />
          {p.status === "ORDERED" && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => setPurchaseInTransit(p.id, true))}>გზაშია</Button>
          )}
          {isOpen && <ReceiveDialog p={p} />}
          {(p.status === "IN_TRANSIT" || p.status === "RECEIVED" || (isOpen && p.payments.length === 0)) && (
            <div className="relative">
              <Button size="icon-sm" variant="ghost" aria-label="სხვა ქმედებები" title="სხვა ქმედებები" aria-expanded={menu}
                onClick={() => setMenu((v) => !v)} disabled={busy}>
                <MoreHorizontal />
              </Button>
              {menu && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setMenu(false)} />
                  <div className="absolute right-0 top-full z-30 mt-1 min-w-52 rounded-lg border border-zinc-200 bg-white p-1 shadow-[0_4px_16px_rgb(0_0_0/0.08)]">
                    {p.status === "IN_TRANSIT" && (
                      <MenuItem onClick={() => act(() => setPurchaseInTransit(p.id, false))}>შეკვეთილზე დაბრუნება</MenuItem>
                    )}
                    {p.status === "RECEIVED" && (
                      <MenuItem onClick={() => act(() => undoReceiveAction(p.id), {
                        title: "მიღების გაუქმება?",
                        description: "ერთეულები მარაგიდან გამოაკლდება და საშუალო თვითღირებულება აღდგება.",
                        confirmLabel: "მიღების გაუქმება",
                      })}>მიღების გაუქმება</MenuItem>
                    )}
                    {isOpen && p.payments.length === 0 && (
                      <MenuItem critical onClick={() => act(() => deletePurchaseAction(p.id), {
                        title: "შესყიდვის წაშლა?",
                        description: "შესყიდვა და მისი ხაზები სამუდამოდ წაიშლება.",
                        confirmLabel: "წაშლა",
                      })}>წაშლა</MenuItem>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <TableBox className="border-y border-zinc-200">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>პროდუქტი</TableHead>
              <TableHead numeric>რაოდ.</TableHead>
              <TableHead numeric>ფასი</TableHead>
              <TableHead numeric>ხარჯების წილი</TableHead>
              <TableHead numeric>თვითღირ. (1 ერთ.)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {p.lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell>{l.productTitle}</TableCell>
                <TableCell numeric>
                  {l.receivedQuantity != null && l.receivedQuantity !== l.quantity
                    ? <span className="text-amber-700" title="მიღებული / შეკვეთილი">{l.receivedQuantity}/{l.quantity}</span>
                    : l.quantity}
                </TableCell>
                <TableCell numeric>{money(l.unitPrice)}</TableCell>
                <TableCell numeric className="text-zinc-600">{money(l.extras)}</TableCell>
                <TableCell numeric className="font-bold">
                  {l.landedUnitCost == null && l.landedPreview != null && <Badge className="mr-1.5 font-normal">წინასწარი</Badge>}
                  {l.landedPreview != null ? money(l.landedPreview) : <span className="text-zinc-400">—</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableBox>

      <CardContent className="space-y-1.5 pt-3">
        <dl className="flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
          <div><dt className="inline text-zinc-500">საქონელი: </dt><dd className="inline">{money(p.totals.goods)}</dd></div>
          {p.costs.map((c) => (
            <div key={c.id}><dt className="inline text-zinc-500">{COST_LABELS[c.kind as CostKind]}: </dt><dd className="inline">{money(c.amount)}{c.note ? ` (${c.note})` : ""}</dd></div>
          ))}
          <div><dt className="inline text-zinc-500">სულ: </dt><dd className="inline font-bold">{money(p.totals.total)}</dd></div>
          <div><dt className="inline text-zinc-500">გადახდილი: </dt><dd className="inline">{money(p.totals.paid)}</dd></div>
          {Math.abs(p.totals.outstanding) > 0.004 && (
            <div className={p.totals.outstanding > 0 ? "text-amber-700" : "text-blue-700"}>
              {p.totals.outstanding > 0 ? `დარჩა გადასახდელი: ${money(p.totals.outstanding)}` : `ზედმეტად გადახდილი: ${money(-p.totals.outstanding)}`}
            </div>
          )}
        </dl>
        {p.notes && <p className="whitespace-pre-line text-caption text-zinc-500">{p.notes}</p>}
        {error && <p className="text-red-700">{error}</p>}
      </CardContent>
    </Card>
  );
}

function MenuItem({ children, onClick, critical = false }: { children: React.ReactNode; onClick: () => void; critical?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex h-8 w-full items-center rounded-md px-2 text-left text-body hover:bg-zinc-100 ${critical ? "text-red-700 hover:bg-red-50" : ""}`}>
      {children}
    </button>
  );
}

function ReceiveDialog({ p }: { p: PurchaseView }) {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [receivedAt, setReceivedAt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const openDialog = () => {
    setCounts(Object.fromEntries(p.lines.map((l) => [l.id, String(l.quantity)])));
    setReceivedAt(dateInputValue());
    setError("");
    setOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    const received = Object.fromEntries(p.lines.map((l) => [l.id, Math.max(0, Math.round(Number(counts[l.id]) || 0))]));
    const res = await receivePurchaseAction(p.id, { receivedAt, received })
      .catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    setOpen(false);
  };

  return (
    <>
      <Button size="sm" onClick={openDialog}>მიღება</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>შესყიდვის მიღება</DialogTitle>
            <DialogDescription>
              დათვალეთ რა ჩამოვიდა. მარაგი გაიზრდება და საშუალო თვითღირებულება განახლდება.
              ნაკლებად ჩამოსული ერთეულების ღირებულება დანარჩენებზე გადანაწილდება.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {p.lines.map((l) => (
              <div key={l.id} className="grid grid-cols-[1fr_90px] items-center gap-2">
                <span>{l.productTitle} <span className="text-zinc-500">(შეკვეთილი {l.quantity})</span></span>
                <Input type="number" min={0} value={counts[l.id] ?? ""} aria-label={`${l.productTitle}: მიღებული`}
                  onChange={(e) => setCounts({ ...counts, [l.id]: e.target.value })} className="text-right tabular-nums" />
              </div>
            ))}
            <div className="grid grid-cols-[1fr_150px] items-center gap-2 border-t border-zinc-100 pt-2">
              <label htmlFor={`recv-${p.id}`}>მიღების თარიღი</label>
              <Input id={`recv-${p.id}`} type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
            </div>
            <p className="text-caption text-zinc-500">
              ყველა ხარჯი (ტრანსპორტირება, განბაჟება) უკვე შეყვანილია? თუ მოგვიანებით გაიგებთ, მიღება შეგიძლიათ გააუქმოთ, ხარჯი დაამატოთ და თავიდან მიიღოთ.
            </p>
          </div>
          {error && <p className="text-red-700">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button onClick={submit} loading={busy}>მიღება</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PaymentsDialog({ p }: { p: PurchaseView }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [payer, setPayer] = useState<"COMPANY" | "FOUNDER">("COMPANY");
  const [paidAt, setPaidAt] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const openDialog = () => {
    setAmount(p.totals.outstanding > 0 ? String(p.totals.outstanding) : "");
    setPaidAt(dateInputValue());
    setNote("");
    setError("");
    setOpen(true);
  };

  const run = async (fn: () => Promise<{ success: boolean; error?: string }>) => {
    setBusy(true);
    setError("");
    const res = await fn().catch(() => ({ success: false, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) setError(res.error ?? "შეცდომა");
    return res.success;
  };

  const confirm = useConfirm();
  const removePayment = async (id: string) => {
    if (await confirm({ title: "გადახდის წაშლა?", description: "გადახდა და მისი ბანკის ან ვალის ჩანაწერი წაიშლება." })) {
      await run(() => deletePurchasePayment(id));
    }
  };

  const add = async () => {
    if (await run(() => addPurchasePayment(p.id, { amount: Number(amount.replace(",", ".")), payer, paidAt, note }))) {
      setAmount("");
      setNote("");
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={openDialog}>
        გადახდები{p.payments.length ? <span className="font-normal text-zinc-500">{p.payments.length}</span> : null}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>გადახდები</DialogTitle>
            <DialogDescription>
              სულ {money(p.totals.total)}, გადახდილი {money(p.totals.paid)}.
              კომპანიის ანგარიშიდან გადახდა ბანკის გასავალია, დამფუძნებლისგან კი კომპანიის ვალი დამფუძნებლისადმი.
              შესყიდვა ხარჯი არ არის: მოგებაში აისახება გაყიდვისას, თვითღირებულებით.
            </DialogDescription>
          </DialogHeader>

          {p.payments.length > 0 && (
            <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
              {p.payments.map((pay) => (
                <div key={pay.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <div className="tabular-nums"><b>{money(pay.amount)}</b> <span className="text-zinc-500">{pay.payer === "COMPANY" ? "კომპანია" : "დამფუძნებელი"}</span></div>
                    <div className="text-caption text-zinc-500">{date(pay.paidAt)}{pay.note ? ` · ${pay.note}` : ""}</div>
                  </div>
                  <Button size="icon-sm" variant="ghost" className="text-zinc-500 hover:text-red-700" disabled={busy}
                    title="წაშლა" aria-label="გადახდის წაშლა" onClick={() => removePayment(pay.id)}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="თანხა, ₾">
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-right tabular-nums" />
            </Field>
            <Field label="ვინ გადაიხადა">
              <NativeSelect value={payer} onChange={(e) => setPayer(e.target.value as "COMPANY" | "FOUNDER")}>
                <option value="COMPANY">კომპანიის ანგარიში</option>
                <option value="FOUNDER">დამფუძნებელი (პირადი)</option>
              </NativeSelect>
            </Field>
            <Field label="თარიღი">
              <Input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
            </Field>
            <Field label="შენიშვნა">
              <Input placeholder="მომწოდებელი, კარგო" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          {error && <p className="text-red-700">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>დახურვა</Button>
            <Button onClick={add} loading={busy} disabled={!(Number(amount.replace(",", ".")) > 0)}>გადახდის დამატება</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
