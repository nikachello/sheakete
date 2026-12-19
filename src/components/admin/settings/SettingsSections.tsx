"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { Settings } from "@/lib/settings";
import { fillScript } from "@/lib/call-queue";
import { saveSettings } from "@/actions/admin/settings-actions";
import { Card, CardContent, CardFooter, CardHeaderRow } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/admin/ui/field";

const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));

/**
 * One settings card with its own Save. Values are kept as text while typing;
 * `toPatch` turns them into the settings it saves. Save is off until something changes.
 */
function useSection<V extends Record<string, string>>(initial: V, toPatch: (v: V) => Partial<Settings>) {
  const [saved, setSaved] = useState(initial);
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = (Object.keys(v) as (keyof V)[]).some((k) => v[k] !== saved[k]);
  const set = (k: keyof V) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((prev) => ({ ...prev, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await saveSettings(toPatch(v)).catch(() => ({ success: false as const, error: "დაფიქსირდა შეცდომა" }));
    setBusy(false);
    if (!res.success) return void toast.error(res.error);
    setSaved(v);
    toast.success("შენახულია");
  };
  const reset = () => setV(saved);
  return { v, set, dirty, busy, submit, reset };
}

function SectionCard({ title, description, section, children }: {
  title: string;
  description?: string;
  section: { dirty: boolean; busy: boolean; submit: (e: React.FormEvent) => void; reset: () => void };
  children: React.ReactNode;
}) {
  return (
    <Card>
      <form onSubmit={section.submit}>
        <CardHeaderRow title={title} description={description} />
        <CardContent className="grid gap-4 sm:grid-cols-2">{children}</CardContent>
        <CardFooter>
          {section.dirty && <Button type="button" variant="ghost" onClick={section.reset} disabled={section.busy}>გაუქმება</Button>}
          <Button type="submit" loading={section.busy} disabled={!section.dirty}>შენახვა</Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export function ShopSection({ settings }: { settings: Settings }) {
  const s = useSection(
    { shopName: settings.shopName, timeZone: settings.timeZone, tax: String(settings.turnoverTaxRate) },
    (v) => ({ shopName: v.shopName, timeZone: v.timeZone, turnoverTaxRate: num(v.tax) }),
  );
  return (
    <SectionCard title="მაღაზია" section={s}>
      <Field label="მაღაზიის სახელი" htmlFor="shopName" hint="ჩანს ადმინის მენიუში.">
        <Input id="shopName" value={s.v.shopName} onChange={s.set("shopName")} maxLength={60} required />
      </Field>
      <Field label="დროის სარტყელი" htmlFor="timeZone" hint="საიდან იწყება „დღეს“. მაგ. Asia/Tbilisi.">
        <Input id="timeZone" value={s.v.timeZone} onChange={s.set("timeZone")} required />
      </Field>
      <Field
        label="ბრუნვის გადასახადი (%)"
        htmlFor="tax"
        hint="მაგ. 1: მცირე ბიზნესის სტატუსი. 0 = არ ითვლება. როცა მითითებულია, „გადასახადის“ ტიპის ხარჯები მის გადახდად ითვლება და ორჯერ არ აკლდება."
      >
        <Input id="tax" type="number" step="0.01" min={0} max={100} value={s.v.tax} onChange={s.set("tax")} className="text-right tabular-nums" required />
      </Field>
    </SectionCard>
  );
}

const SAMPLE = { name: "ნინო", product: "ფენი X200", price: "89 ₾", city: "ქუთაისი" };

export function CallsSection({ settings }: { settings: Settings }) {
  const s = useSection(
    { script: settings.callScript, retry: String(settings.noAnswerRetryMinutes), callMin: String(settings.callWithinMinutes) },
    (v) => ({ callScript: v.script, noAnswerRetryMinutes: num(v.retry), callWithinMinutes: num(v.callMin) }),
  );
  return (
    <SectionCard
      title="ზარები"
      description="ზარების ეკრანი: რას ეუბნება ოპერატორი მომხმარებელს და როდის ბრუნდება უპასუხო ლიდი რიგში."
      section={s}
    >
      <div className="space-y-3 sm:col-span-2">
        <Field
          label="ზარის ტექსტი"
          htmlFor="script"
          hint="{name}, {product}, {price} და {city} ზარის დროს ავტომატურად ჩაისმება."
        >
          <Textarea id="script" rows={7} maxLength={2000} value={s.v.script} onChange={s.set("script")} />
        </Field>
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
          <div className="text-caption text-zinc-500">ასე გამოჩნდება ზარის ეკრანზე (მაგალითი)</div>
          <p className="mt-1 whitespace-pre-line">{fillScript(s.v.script, SAMPLE) || "ტექსტი ცარიელია: ზარის ეკრანზე არ გამოჩნდება."}</p>
        </div>
      </div>
      <Field label="ახალ ლიდს დავურეკოთ (წუთში)" htmlFor="callMin" hint="უფრო გვიან „დღეს“ ეკრანი გაფრთხილებს.">
        <Input id="callMin" type="number" min={5} value={s.v.callMin} onChange={s.set("callMin")} className="text-right tabular-nums" required />
      </Field>
      <Field label="უპასუხო ლიდი რიგში ბრუნდება (წუთში)" htmlFor="retry">
        <Input id="retry" type="number" min={5} value={s.v.retry} onChange={s.set("retry")} className="text-right tabular-nums" required />
      </Field>
    </SectionCard>
  );
}

export function AlertsSection({ settings }: { settings: Settings }) {
  const s = useSection(
    {
      ship: String(settings.shipWithinHours),
      transit: String(settings.transitAlertDays),
      remit: String(settings.remittanceAlertDays),
      quiet: String(settings.quietLeadsHours),
      restock: String(settings.restockLeadDays),
    },
    (v) => ({
      shipWithinHours: num(v.ship),
      transitAlertDays: num(v.transit),
      remittanceAlertDays: num(v.remit),
      quietLeadsHours: num(v.quiet),
      restockLeadDays: num(v.restock),
    }),
  );
  const n = "text-right tabular-nums";
  return (
    <SectionCard title="გაფრთხილებები" description="როდის მოინიშნოს რამე „დღეს“ ეკრანზე და მარაგში." section={s}>
      <Field label="დადასტურებული გაიგზავნოს (საათში)" htmlFor="ship">
        <Input id="ship" type="number" min={1} value={s.v.ship} onChange={s.set("ship")} className={n} required />
      </Field>
      <Field label="კურიერთან გადამოწმება (დღის შემდეგ)" htmlFor="transit" hint="ამანათი, რომელიც ამდენ დღეზე მეტია გზაში.">
        <Input id="transit" type="number" min={1} value={s.v.transit} onChange={s.set("transit")} className={n} required />
      </Field>
      <Field label="კურიერის ჩარიცხვა დაგვიანებულია (დღის შემდეგ)" htmlFor="remit">
        <Input id="remit" type="number" min={1} value={s.v.remit} onChange={s.set("remit")} className={n} required />
      </Field>
      <Field label="ახალი ლიდი არ შემოსულა (საათის შემდეგ)" htmlFor="quiet" hint="თუ ამდენ საათში ერთი ლიდიც არ შემოვიდა.">
        <Input id="quiet" type="number" min={1} value={s.v.quiet} onChange={s.set("quiet")} className={n} required />
      </Field>
      <Field label="ახალი შესყიდვა ჩამოდის (დღეში)" htmlFor="restock" hint="მარაგი, რომელიც ამაზე ადრე ამოიწურება, მოინიშნება შესაკვეთად.">
        <Input id="restock" type="number" min={1} value={s.v.restock} onChange={s.set("restock")} className={n} required />
      </Field>
    </SectionCard>
  );
}

export function DeliverySection({ settings, municipalities }: { settings: Settings; municipalities: string[] }) {
  const s = useSection(
    {
      origin: settings.originMunicipality,
      unitWeight: String(settings.defaultUnitWeightKg),
      fallback: String(settings.fallbackDeliveryFee),
    },
    (v) => ({ originMunicipality: v.origin, defaultUnitWeightKg: num(v.unitWeight), fallbackDeliveryFee: num(v.fallback) }),
  );
  return (
    <SectionCard title="მიწოდება" description="ამანათის ზონის, წონის და საფასურის საწყისი მნიშვნელობები." section={s}>
      <Field label="საიდან იგზავნება ამანათები" htmlFor="origin" hint="განსაზღვრავს „იგივე ქალაქი“ და „ადგილობრივ სოფელში“ ზონებს.">
        <Input id="origin" value={s.v.origin} list="origin-municipalities" onChange={s.set("origin")} required />
        <datalist id="origin-municipalities">
          {municipalities.map((m) => <option key={m} value={m} />)}
        </datalist>
      </Field>
      <Field label="ერთეულის წონა ნაგულისხმევად (კგ)" htmlFor="unitWeight" hint="პროდუქტებისთვის, რომლებსაც საკუთარი წონა არ აქვთ.">
        <Input id="unitWeight" type="number" step="0.01" min={0.01} value={s.v.unitWeight} onChange={s.set("unitWeight")} className="text-right tabular-nums" required />
      </Field>
      <Field label="საფასური, თუ ადგილი სიაში არ არის (₾)" htmlFor="fallback" hint="როცა ადგილი ხელით იწერება და კურიერის სიაში ვერ მოიძებნა. 0 = არ ჩაიწეროს.">
        <Input id="fallback" type="number" step="0.01" min={0} value={s.v.fallback} onChange={s.set("fallback")} className="text-right tabular-nums" required />
      </Field>
    </SectionCard>
  );
}
