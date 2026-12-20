"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { toast } from "sonner";
import type { OrderStatus } from "@prisma-client";
import { previewSmsAudience, sendCustomSmsAction } from "@/actions/admin/sms-actions";
import { useConfirm } from "@/components/admin/ui/confirm";
import { CheckboxLabel, Field, NativeSelect } from "@/components/admin/ui/field";
import { Segmented } from "@/components/admin/ui/segmented";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { SMS_MAX_LENGTH, smsParts } from "@/lib/sms";
import { formatPhone } from "@/lib/phone";

type Mode = "orders" | "phones";

const STATUSES: OrderStatus[] = ["PENDING", "NO_ANSWER", "CALLBACK", "CONFIRMED", "SHIPPED", "DELIVERED", "REFUSED", "RETURNED", "CANCELLED"];
const PERIODS = [
  { value: "", label: "ნებისმიერ დროს" },
  { value: "7", label: "ბოლო 7 დღე" },
  { value: "30", label: "ბოლო 30 დღე" },
  { value: "90", label: "ბოლო 3 თვე" },
  { value: "365", label: "ბოლო წელი" },
];

type Preview = { count: number; people: { phone: string; name: string | null }[]; invalid: string[] } | null;

/** Write one SMS and send it to customers picked by their orders, or to numbers typed by hand. */
export function SmsComposer({ products, smsOn }: { products: string[]; smsOn: boolean }) {
  const confirm = useConfirm();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("orders");
  const [statuses, setStatuses] = useState<OrderStatus[]>(["DELIVERED"]);
  const [product, setProduct] = useState("");
  const [days, setDays] = useState("");
  const [phones, setPhones] = useState("");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview>(null);
  // Numbers unticked by hand. Everyone the filter finds starts ticked.
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState(false);

  const audience = useMemo(() => mode === "phones"
    ? { mode, phones }
    : { mode, statuses, product: product || undefined, days: days ? Number(days) : undefined },
  [mode, phones, statuses, product, days]);

  // Count the people again shortly after the choice stops changing.
  useEffect(() => {
    const empty = mode === "orders" ? statuses.length === 0 : !phones.trim();
    if (empty) { setPreview({ count: 0, people: [], invalid: [] }); return; }
    let stale = false;
    const timer = setTimeout(async () => {
      const res = await previewSmsAudience(audience);
      if (!stale) setPreview(res.success ? res : null);
    }, 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [audience, mode, statuses.length, phones]);

  const parts = smsParts(text.trim());
  const left = preview?.people.filter((p) => excluded.has(p.phone)).length ?? 0;
  const people = Math.max(0, (preview?.count ?? 0) - left);
  const tick = (phone: string) => setExcluded((set) => {
    const next = new Set(set);
    if (next.has(phone)) next.delete(phone); else next.add(phone);
    return next;
  });
  const tickAll = (on: boolean) => setExcluded(on ? new Set() : new Set(preview?.people.map((p) => p.phone)));
  const toggle = (s: OrderStatus) =>
    setStatuses((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]));

  const send = async () => {
    if (sending || !text.trim() || people === 0) return;
    const ok = await confirm({
      title: `გავუგზავნოთ SMS ${people} ადამიანს?`,
      description: <>სულ დაიხარჯება დაახლოებით {people * parts} SMS. ტექსტი: <q>{text.trim()}</q></>,
      confirmLabel: "გაგზავნა",
      destructive: false,
    });
    if (!ok) return;
    setSending(true);
    try {
      const res = await sendCustomSmsAction(audience, text, [...excluded]);
      if (!res.success) return void toast.error(res.error);
      if (res.sent > 0) toast.success(`${res.sent} SMS გაიგზავნა`);
      if (res.failed > 0) toast.error(`${res.failed} SMS ვერ გაიგზავნა: ${res.error}`);
      if (res.failed === 0) setText("");
      router.refresh();
    } finally {
      setSending(false);
    }
  };

  return (
    <Card>
      <CardHeaderRow title="ახალი SMS" description="აირჩიეთ ვის მიუვიდეს, დაწერეთ ტექსტი და გააგზავნეთ. შავ სიაში მყოფ ნომრებს SMS არ მიუვა." />
      <CardContent className="space-y-4">
        {!smsOn && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
            SMS ჯერ ჩართული არ არის: Vercel-ში SMSOFFICE_API_KEY აკლია. სიის ნახვა შეგიძლიათ, გაგზავნა ჯერ ვერა.
          </p>
        )}

        <Field label="ვის">
          <Segmented<Mode>
            options={[
              { value: "orders", label: "მყიდველები შეკვეთების მიხედვით" },
              { value: "phones", label: "ნომრები ხელით" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </Field>

        {mode === "orders" ? (
          <div className="space-y-3">
            <Field label="შეკვეთის სტატუსი" hint="ვისაც ერთი მაინც ასეთი შეკვეთა აქვს.">
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {STATUSES.map((s) => (
                  <CheckboxLabel key={s} checked={statuses.includes(s)} onChange={() => toggle(s)}>{STAGE_LABELS[s]}</CheckboxLabel>
                ))}
              </div>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="პროდუქტი">
                <NativeSelect value={product} onChange={(e) => setProduct(e.target.value)}>
                  <option value="">ყველა პროდუქტი</option>
                  {products.map((p) => <option key={p} value={p}>{p}</option>)}
                </NativeSelect>
              </Field>
              <Field label="შეკვეთის დრო">
                <NativeSelect value={days} onChange={(e) => setDays(e.target.value)}>
                  {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </NativeSelect>
              </Field>
            </div>
          </div>
        ) : (
          <Field label="ტელეფონის ნომრები" hint="თითო ხაზზე ერთი, ან მძიმით გამოყოფილი.">
            <Textarea rows={4} value={phones} onChange={(e) => setPhones(e.target.value)} placeholder={"555 12 34 56\n599 00 11 22"} />
          </Field>
        )}

        <div className="rounded-lg bg-zinc-50 px-3 py-2">
          {preview == null ? (
            <span className="text-zinc-500">ითვლება…</span>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span>
                  <b>{people} ადამიანი</b>
                  {left > 0 && <span className="text-zinc-600"> ({preview.count}-დან {left} მოხსნილია)</span>}
                </span>
                {preview.people.length > 1 && (
                  <span className="text-caption">
                    <button type="button" className="underline underline-offset-2" onClick={() => tickAll(true)}>ყველას მონიშვნა</button>
                    {" · "}
                    <button type="button" className="underline underline-offset-2" onClick={() => tickAll(false)}>ყველას მოხსნა</button>
                  </span>
                )}
              </div>
              {preview.people.length > 0 && (
                <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto border-t border-zinc-200 pt-2" aria-label="მიმღებები">
                  {preview.people.map((p) => (
                    <li key={p.phone}>
                      <CheckboxLabel checked={!excluded.has(p.phone)} onChange={() => tick(p.phone)}>
                        {p.name && <>{p.name} </>}<span className="tabular-nums text-zinc-500">{formatPhone(p.phone.slice(3))}</span>
                      </CheckboxLabel>
                    </li>
                  ))}
                </ul>
              )}
              {preview.invalid.length > 0 && (
                <p className="text-caption text-red-700">არასწორი ნომრები (გამოტოვდება): {preview.invalid.join(", ")}</p>
              )}
            </>
          )}
        </div>

        <Field
          label="ტექსტი"
          hint={`${[...text.trim()].length} სიმბოლო · ${parts} SMS თითო ადამიანზე${people > 0 && parts > 0 ? ` · სულ ~${people * parts} SMS` : ""}. ქართულად ერთ SMS-ში 70 სიმბოლო ეტევა.`}
        >
          <Textarea rows={3} maxLength={SMS_MAX_LENGTH} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <p className="text-caption text-zinc-500">
          შეკვეთის შესახებ ინფორმაცია ყველას შეგიძლიათ მისწეროთ. სარეკლამო SMS (ფასდაკლება, ახალი პროდუქტი) მხოლოდ მათ, ვინც ამაზე თანხმობა მოგცათ.
        </p>

        <Button onClick={send} loading={sending} disabled={!smsOn || !text.trim() || people === 0}>
          <Send />გაგზავნა{people > 0 ? ` (${people})` : ""}
        </Button>
      </CardContent>
    </Card>
  );
}
