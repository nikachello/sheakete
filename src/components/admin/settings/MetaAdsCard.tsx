"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { saveSettings } from "@/actions/admin/settings-actions";
import { linkCampaignProduct, syncAdSpendNow } from "@/actions/admin/ads-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { monthName } from "@/lib/months";
import type { AdCampaignRow, AdSyncStatus } from "@/services/ads/meta-ads.service";

const money = (n: number) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₾`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ka-GE") : "—");

type Msg = { ok: boolean; text: string } | null;

function CampaignRow({ c, products }: { c: AdCampaignRow; products: { id: string; title: string }[] }) {
  const [value, setValue] = useState(c.productId ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const change = async (next: string) => {
    setValue(next);
    setState("saving");
    const res = await linkCampaignProduct(c.id, next || null);
    setState(res.success ? "saved" : "error");
  };
  return (
    <tr className="border-b last:border-0">
      <td className="p-2">
        {c.name}
        <span className="block text-xs text-zinc-500">ბოლო ხარჯი: {c.lastDay ?? "—"}</span>
      </td>
      <td className="p-2 text-right whitespace-nowrap">{money(c.spend30)}</td>
      <td className="p-2">
        <select
          className="h-8 w-full rounded border bg-background px-2 text-sm"
          value={value}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">— არ არის მიბმული —</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          {/* A product removed from the catalogue keeps showing as linked. */}
          {c.productId && !products.some((p) => p.id === c.productId) && (
            <option value={c.productId}>{c.productTitle ?? c.productId}</option>
          )}
        </select>
      </td>
      <td className="p-2 text-xs w-20">
        {state === "saving" && <span className="text-zinc-500">...</span>}
        {state === "saved" && <span className="text-green-700">შენახულია</span>}
        {state === "error" && <span className="text-red-600">შეცდომა</span>}
      </td>
    </tr>
  );
}

export function MetaAdsCard({ accountId, payer, status, campaigns, products, months }: {
  accountId: string;
  payer: "founder" | "company";
  status: AdSyncStatus;
  campaigns: AdCampaignRow[];
  products: { id: string; title: string }[];
  /** Months offered for re-reading, newest first. */
  months: { year: number; month: number }[];
}) {
  const router = useRouter();
  const [account, setAccount] = useState(accountId);
  const [payerValue, setPayerValue] = useState(payer);
  const [month, setMonth] = useState(months[0] ? `${months[0].year}-${months[0].month}` : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const save = async () => {
    setMsg(null);
    if (!/^((act_)?\d{5,25})?$/.test(account.trim())) {
      return setMsg({
        ok: false,
        text: account.trim().startsWith("EAA")
          ? "ეს წვდომის ტოკენია — ის სერვერზე META_ADS_ACCESS_TOKEN-ში ჩაიწერება. აქ ანგარიშის ID (ციფრები) შეიყვანეთ."
          : "ანგარიშის ID მხოლოდ ციფრებია, მაგ. act_1234567890",
      });
    }
    setBusy(true);
    const res = await saveSettings({ metaAdAccountId: account.trim(), metaAdsPayer: payerValue });
    setBusy(false);
    setMsg(res.success ? { ok: true, text: "შენახულია" } : { ok: false, text: res.error });
    if (res.success) router.refresh();
  };

  const sync = async (whole: boolean) => {
    setBusy(true);
    setMsg(null);
    const [y, m] = month.split("-").map(Number);
    const res = await syncAdSpendNow(whole ? { year: y, month: m } : undefined);
    setBusy(false);
    setMsg(
      res.success
        ? { ok: true, text: `განახლდა ${res.data!.since} – ${res.data!.until}: ${money(res.data!.totalGel)}` }
        : { ok: false, text: res.error },
    );
    if (res.success) router.refresh();
  };

  const dirty = account.trim() !== accountId || payerValue !== payer;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Meta რეკლამის ხარჯი</CardTitle>
        <p className="text-sm text-muted-foreground">
          ყოველ საათში ავტომატურად იტვირთება ბოლო 7 დღე. დოლარი ₾-ში ითვლება ეროვნული ბანკის იმ დღის კურსით.
          თვის ჯამი ხარჯებში „მარკეტინგად“ ჩაიწერება — ხელით აღარ შეიყვანოთ.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
          <label className="text-sm space-y-1">
            <span className="text-zinc-600">რეკლამის ანგარიშის ID</span>
            <Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="act_1234567890" />
          </label>
          <label className="text-sm space-y-1">
            <span className="text-zinc-600">ვინ იხდის</span>
            <select
              className="h-9 w-full rounded border bg-background px-2 text-sm"
              value={payerValue}
              onChange={(e) => setPayerValue(e.target.value as "founder" | "company")}
            >
              <option value="founder">ჩემი პირადი ბარათი (კომპანია მმართებს)</option>
              <option value="company">კომპანიის ბანკი</option>
            </select>
          </label>
          <Button onClick={save} disabled={busy || !dirty}>შენახვა</Button>
        </div>

        <div className="text-sm space-y-1">
          {status.configured ? (
            <p>
              ბოლო წარმატებული: <b>{when(status.lastOkAt)}</b>
              {status.lastError && <span className="text-red-600"> · ბოლო მცდელობა: {status.lastError}</span>}
            </p>
          ) : (
            <p className="text-amber-700">ჯერ არ არის ჩართული: {status.missing}</p>
          )}
          {status.overlapMonths.length > 0 && (
            <p className="text-red-600">
              ამ თვეებში ხელით შეყვანილი მარკეტინგიც არის და ორჯერ ითვლება:{" "}
              {status.overlapMonths.map((m) => monthName(Number(m.slice(0, 4)), Number(m.slice(5)))).join(", ")}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => sync(false)} disabled={busy || !status.configured}>
            <RefreshCw className={`size-4 mr-1 ${busy ? "animate-spin" : ""}`} />
            ახლავე განახლება
          </Button>
          <span className="text-sm text-zinc-500">ან მთელი თვე თავიდან:</span>
          <select
            className="h-9 rounded border bg-background px-2 text-sm"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            {months.map((m) => (
              <option key={`${m.year}-${m.month}`} value={`${m.year}-${m.month}`}>{monthName(m.year, m.month)}</option>
            ))}
          </select>
          <Button variant="outline" onClick={() => sync(true)} disabled={busy || !status.configured}>ჩატვირთვა</Button>
          {msg && <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</span>}
        </div>

        {campaigns.length > 0 && (
          <div>
            <p className="text-sm font-medium mb-1">კამპანია → პროდუქტი</p>
            <p className="text-xs text-zinc-500 mb-2">
              მიბმის შემდეგ ფინანსების გვერდზე თითო პროდუქტს თავისი რეკლამის ხარჯი და მოგება ეჩვენება.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-zinc-500">
                  <tr>
                    <th className="p-2">კამპანია</th>
                    <th className="p-2 text-right">30 დღე</th>
                    <th className="p-2">პროდუქტი</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => <CampaignRow key={c.id} c={c} products={products} />)}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
