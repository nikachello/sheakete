"use client";

import { useState } from "react";
import type { Settings } from "@/lib/settings";
import { saveSettings } from "@/actions/admin/settings-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function GeneralSettingsForm({ settings, municipalities }: { settings: Settings; municipalities: string[] }) {
  const [shopName, setShopName] = useState(settings.shopName);
  const [tax, setTax] = useState(String(settings.turnoverTaxRate));
  const [origin, setOrigin] = useState(settings.originMunicipality);
  const [unitWeight, setUnitWeight] = useState(String(settings.defaultUnitWeightKg));
  const [fallbackFee, setFallbackFee] = useState(String(settings.fallbackDeliveryFee));
  const [timeZone, setTimeZone] = useState(settings.timeZone);
  const [callMin, setCallMin] = useState(String(settings.callWithinMinutes));
  const [shipHours, setShipHours] = useState(String(settings.shipWithinHours));
  const [transitDays, setTransitDays] = useState(String(settings.transitAlertDays));
  const [remitDays, setRemitDays] = useState(String(settings.remittanceAlertDays));
  const [quietHours, setQuietHours] = useState(String(settings.quietLeadsHours));
  const [restockDays, setRestockDays] = useState(String(settings.restockLeadDays));
  const [retryMin, setRetryMin] = useState(String(settings.noAnswerRetryMinutes));
  const [script, setScript] = useState(settings.callScript);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const res = await saveSettings({
      shopName,
      turnoverTaxRate: num(tax),
      originMunicipality: origin,
      defaultUnitWeightKg: num(unitWeight),
      fallbackDeliveryFee: num(fallbackFee),
      timeZone,
      callWithinMinutes: num(callMin),
      shipWithinHours: num(shipHours),
      transitAlertDays: num(transitDays),
      remittanceAlertDays: num(remitDays),
      quietLeadsHours: num(quietHours),
      restockLeadDays: num(restockDays),
      noAnswerRetryMinutes: num(retryMin),
      callScript: script,
    });
    setBusy(false);
    setStatus(res.success ? { ok: true, text: "შენახულია" } : { ok: false, text: res.error });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>ზოგადი</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
          <Field id="shopName" label="მაღაზიის სახელი">
            <Input id="shopName" value={shopName} onChange={(e) => setShopName(e.target.value)} maxLength={60} />
          </Field>

          <Field
            id="tax"
            label="ბრუნვის გადასახადი (%)"
            hint="მაგ. 1 — მცირე ბიზნესის სტატუსი. 0 = არ ითვლება. როცა მითითებულია, „გადასახადის“ ტიპის ხარჯები ითვლება მის გადახდად და ორჯერ არ აკლდება."
          >
            <Input id="tax" type="number" step="0.01" min={0} max={100} value={tax} onChange={(e) => setTax(e.target.value)} />
          </Field>

          <Field id="origin" label="საიდან იგზავნება ამანათები" hint="განსაზღვრავს „იგივე ქალაქი“ / „ადგილობრივ სოფელში“ ზონებს.">
            <Input id="origin" value={origin} list="origin-municipalities" onChange={(e) => setOrigin(e.target.value)} />
            <datalist id="origin-municipalities">
              {municipalities.map((m) => <option key={m} value={m} />)}
            </datalist>
          </Field>

          <Field id="unitWeight" label="ერთეულის წონა ნაგულისხმევად (კგ)" hint="პროდუქტებისთვის, რომლებსაც საკუთარი წონა არ აქვთ.">
            <Input id="unitWeight" type="number" step="0.01" min={0.01} value={unitWeight} onChange={(e) => setUnitWeight(e.target.value)} />
          </Field>

          <Field id="fallbackFee" label="მიწოდების საფასური — სიაში არარსებული ადგილი" hint="როცა ადგილი ხელით იწერება და კურიერის სიაში ვერ მოიძებნა. 0 = არ ჩაიწეროს.">
            <Input id="fallbackFee" type="number" step="0.01" min={0} value={fallbackFee} onChange={(e) => setFallbackFee(e.target.value)} />
          </Field>

          <Field id="timeZone" label="დროის სარტყელი" hint="საიდან იწყება „დღეს“. მაგ. Asia/Tbilisi.">
            <Input id="timeZone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} />
          </Field>

          <div className="sm:col-span-2 border-t pt-4">
            <h3 className="text-sm font-semibold">„დღეს“ ეკრანის გაფრთხილებები</h3>
          </div>

          <Field id="callMin" label="ახალ ლიდს დავურეკოთ (წუთში)">
            <Input id="callMin" type="number" min={5} value={callMin} onChange={(e) => setCallMin(e.target.value)} />
          </Field>
          <Field id="shipHours" label="დადასტურებული გაიგზავნოს (საათში)">
            <Input id="shipHours" type="number" min={1} value={shipHours} onChange={(e) => setShipHours(e.target.value)} />
          </Field>
          <Field id="transitDays" label="კურიერთან გადამოწმება (დღის შემდეგ)">
            <Input id="transitDays" type="number" min={1} value={transitDays} onChange={(e) => setTransitDays(e.target.value)} />
          </Field>
          <Field id="remitDays" label="კურიერის ჩარიცხვა დაგვიანებულია (დღის შემდეგ)">
            <Input id="remitDays" type="number" min={1} value={remitDays} onChange={(e) => setRemitDays(e.target.value)} />
          </Field>
          <Field id="quietHours" label="ახალი ლიდი არ შემოსულა (საათის შემდეგ)" hint="„დღეს“ ეკრანი გაფრთხილებს, თუ ამდენ საათში ერთი ლიდიც არ შემოვიდა.">
            <Input id="quietHours" type="number" min={1} value={quietHours} onChange={(e) => setQuietHours(e.target.value)} />
          </Field>
          <Field id="restockDays" label="ახალი შესყიდვა ჩამოდის (დღეში)" hint="მარაგი, რომელიც ამაზე ადრე ამოიწურება, მოინიშნება შესაკვეთად.">
            <Input id="restockDays" type="number" min={1} value={restockDays} onChange={(e) => setRestockDays(e.target.value)} />
          </Field>

          <div className="sm:col-span-2 border-t pt-4">
            <h3 className="text-sm font-semibold">ზარების ეკრანი</h3>
          </div>
          <Field id="retryMin" label="უპასუხო ლიდი რიგში ბრუნდება (წუთში)">
            <Input id="retryMin" type="number" min={5} value={retryMin} onChange={(e) => setRetryMin(e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="script" label="ზარის ტექსტი" hint="{name}, {product}, {price} და {city} ავტომატურად ჩაისმება.">
              <Textarea id="script" rows={4} maxLength={2000} value={script} onChange={(e) => setScript(e.target.value)} />
            </Field>
          </div>

          <div className="sm:col-span-2 flex items-center gap-3">
            <Button type="submit" disabled={busy}>{busy ? "..." : "შენახვა"}</Button>
            {status && <span className={`text-sm ${status.ok ? "text-green-700" : "text-red-600"}`}>{status.text}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
