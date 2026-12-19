"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { monthKey as key, monthName } from "@/lib/months";
import { PRESET_LABELS, RANGE_PRESETS, type RangePreset } from "@/lib/periods";
import { NativeSelect } from "@/components/admin/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const CUSTOM = "custom";

/** Month, a quick range ("last 7 days") or any two dates. Writes ?month=, ?range= or ?from=&to=. */
export function PeriodPicker({ months = [], selected, range, today, oldest, keep, path = "/admin/finances" }: {
  /** Months that can be picked; none for a report that only knows days. */
  months?: { year: number; month: number }[];
  selected?: { year: number; month: number };
  /** The range being shown; null when a month is shown. */
  range: { preset: RangePreset | null; from: string; to: string } | null;
  /** Today in the shop's time zone, "YYYY-MM-DD": the last day that can be picked. */
  today: string;
  /** The first day that can be picked, when the data does not go further back. */
  oldest?: string;
  path?: string;
  /** Query kept on every link, such as "tab=money". */
  keep?: string;
}) {
  const base = `${path}?${keep ? `${keep}&` : ""}`;
  const router = useRouter();
  const shown = range ? range.preset ?? CUSTOM : selected ? key(selected) : CUSTOM;
  const [choice, setChoice] = useState(shown);
  const [from, setFrom] = useState(range?.from ?? (selected ? `${key(selected)}-01` : today));
  const [to, setTo] = useState(range?.to ?? today);
  const valid = from !== "" && to !== "" && from <= to;

  const pick = (value: string) => {
    setChoice(value);
    if (value === CUSTOM) return; // wait for the two dates
    const preset = RANGE_PRESETS.some((p) => p === value);
    router.push(`${base}${preset ? "range" : "month"}=${value}`);
  };

  return (
    <form
      className="flex flex-wrap items-center justify-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(`${base}from=${from}&to=${to}`);
      }}
    >
      {choice === CUSTOM && (
        <>
          <Input type="date" className="w-auto" aria-label="დასაწყისი" value={from} min={oldest} max={to || today} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" className="w-auto" aria-label="დასასრული" value={to} min={from || oldest} max={today} onChange={(e) => setTo(e.target.value)} />
          <Button type="submit" variant="outline" disabled={!valid}>ჩვენება</Button>
        </>
      )}
      <NativeSelect className="w-auto min-w-[160px]" aria-label="პერიოდი" value={choice} onChange={(e) => pick(e.target.value)}>
        <optgroup label="პერიოდი">
          {RANGE_PRESETS.map((p) => <option key={p} value={p}>{PRESET_LABELS[p]}</option>)}
          <option value={CUSTOM}>თარიღების არჩევა</option>
        </optgroup>
        {months.length > 0 && (
          <optgroup label="თვე">
            {months.map((m) => <option key={key(m)} value={key(m)}>{monthName(m.year, m.month)}</option>)}
          </optgroup>
        )}
      </NativeSelect>
    </form>
  );
}
