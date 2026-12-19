"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { saveSettings } from "@/actions/admin/settings-actions";
import { linkCampaignProduct, syncAdSpendNow } from "@/actions/admin/ads-actions";
import { toast } from "sonner";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Banner } from "@/components/ui/alert";
import { Field, NativeSelect } from "@/components/admin/ui/field";
import { SectionLabel } from "@/components/admin/ui/page";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { monthName } from "@/lib/months";
import type { AdCampaignRow, AdSyncStatus } from "@/services/ads/meta-ads.service";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format-date";

const money = formatMoney;
const when = (iso: string | null) => (iso ? formatDateTime(iso) : "—");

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
    <TableRow>
      <TableCell className="max-w-[320px]">
        <span className="block truncate">{c.name}</span>
        <span className="block text-caption text-zinc-500">ბოლო ხარჯი: {c.lastDay ?? "—"}</span>
      </TableCell>
      <TableCell numeric>{money(c.spend30)}</TableCell>
      <TableCell className="min-w-[220px]">
        <NativeSelect value={value} aria-label="პროდუქტი" onChange={(e) => change(e.target.value)}>
          <option value="">არ არის მიბმული</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          {/* A product removed from the catalogue keeps showing as linked. */}
          {c.productId && !products.some((p) => p.id === c.productId) && (
            <option value={c.productId}>{c.productTitle ?? c.productId}</option>
          )}
        </NativeSelect>
      </TableCell>
      <TableCell className="w-24 text-caption">
        {state === "saving" && <span className="text-zinc-500">ინახება</span>}
        {state === "saved" && <span className="text-zinc-500">შენახულია</span>}
        {state === "error" && <span className="text-red-700">შეცდომა</span>}
      </TableCell>
    </TableRow>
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
  const [accountError, setAccountError] = useState("");

  const save = async () => {
    setAccountError("");
    if (!/^((act_)?\d{5,25})?$/.test(account.trim())) {
      return setAccountError(
        account.trim().startsWith("EAA")
          ? "ეს წვდომის ტოკენია: ის სერვერზე META_ADS_ACCESS_TOKEN-ში ჩაიწერება. აქ ანგარიშის ID (ციფრები) შეიყვანეთ."
          : "ანგარიშის ID მხოლოდ ციფრებია, მაგ. act_1234567890",
      );
    }
    setBusy(true);
    const res = await saveSettings({ metaAdAccountId: account.trim(), metaAdsPayer: payerValue });
    setBusy(false);
    if (res.success) { toast.success("შენახულია"); router.refresh(); }
    else toast.error(res.error);
  };

  const sync = async (whole: boolean) => {
    setBusy(true);
    const [y, m] = month.split("-").map(Number);
    const res = await syncAdSpendNow(whole ? { year: y, month: m } : undefined);
    setBusy(false);
    if (res.success) {
      toast.success(`განახლდა ${res.data!.since} – ${res.data!.until}: ${money(res.data!.totalGel)}`);
      router.refresh();
    } else toast.error(res.error);
  };

  const dirty = account.trim() !== accountId || payerValue !== payer;

  return (
    <Card>
      <CardHeaderRow
        title="Meta რეკლამის ხარჯი"
        description="ყოველ საათში ავტომატურად იტვირთება ბოლო 7 დღე. დოლარი ₾-ში ითვლება ეროვნული ბანკის იმ დღის კურსით. თვის ჯამი ხარჯებში „მარკეტინგად“ ჩაიწერება, ხელით აღარ შეიყვანოთ."
      />
      <CardContent className="space-y-4">
        <div className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="რეკლამის ანგარიშის ID" error={accountError || undefined}>
            <Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="act_1234567890" />
          </Field>
          <Field label="ვინ იხდის">
            <NativeSelect value={payerValue} onChange={(e) => setPayerValue(e.target.value as "founder" | "company")}>
              <option value="founder">ჩემი პირადი ბარათი (კომპანია მმართებს)</option>
              <option value="company">კომპანიის ბანკი</option>
            </NativeSelect>
          </Field>
          <Button onClick={save} loading={busy && dirty} disabled={busy || !dirty} className="sm:mt-5">შენახვა</Button>
        </div>

        {status.configured ? (
          <p className="text-zinc-600">
            ბოლო წარმატებული: <span className="text-zinc-900">{when(status.lastOkAt)}</span>
          </p>
        ) : (
          <Banner tone="warning">ჯერ არ არის ჩართული: {status.missing}</Banner>
        )}
        {status.configured && status.lastError && <Banner tone="critical">ბოლო მცდელობა: {status.lastError}</Banner>}
        {status.overlapMonths.length > 0 && (
          <Banner tone="critical">
            ამ თვეებში ხელით შეყვანილი მარკეტინგიც არის და ორჯერ ითვლება:{" "}
            {status.overlapMonths.map((m) => monthName(Number(m.slice(0, 4)), Number(m.slice(5)))).join(", ")}
          </Banner>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => sync(false)} disabled={busy || !status.configured}>
            <RefreshCw className={busy ? "animate-spin" : undefined} />
            ახლავე განახლება
          </Button>
          <span className="px-1 text-zinc-500">ან მთელი თვე თავიდან:</span>
          <NativeSelect className="w-auto min-w-[150px]" aria-label="თვე" value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={`${m.year}-${m.month}`} value={`${m.year}-${m.month}`}>{monthName(m.year, m.month)}</option>
            ))}
          </NativeSelect>
          <Button variant="outline" onClick={() => sync(true)} disabled={busy || !status.configured}>ჩატვირთვა</Button>
        </div>
      </CardContent>

      {campaigns.length > 0 && (
        <div className="border-t border-zinc-200">
          <div className="px-4 pt-3 pb-2">
            <SectionLabel>კამპანიის მიბმა პროდუქტზე</SectionLabel>
            <p className="mt-0.5 text-caption text-zinc-500">
              მიბმის შემდეგ ფინანსების გვერდზე თითო პროდუქტს თავისი რეკლამის ხარჯი და მოგება ეჩვენება.
            </p>
          </div>
          <TableBox className="max-h-[480px] border-t border-zinc-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>კამპანია</TableHead>
                  <TableHead numeric>30 დღე</TableHead>
                  <TableHead>პროდუქტი</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((c) => <CampaignRow key={c.id} c={c} products={products} />)}
              </TableBody>
            </Table>
          </TableBox>
        </div>
      )}
    </Card>
  );
}
