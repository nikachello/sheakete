"use client";

import { useRouter } from "next/navigation";
import { monthKey as key, monthName } from "@/lib/months";
import { NativeSelect } from "@/components/admin/ui/field";

export function MonthPicker({ months, selected, path = "/admin/finances" }: {
  months: { year: number; month: number }[];
  selected: { year: number; month: number };
  /** The page the ?month= link goes to. */
  path?: string;
}) {
  const router = useRouter();
  return (
    <NativeSelect
      className="w-auto min-w-[160px]"
      aria-label="თვე"
      value={key(selected)}
      onChange={(e) => router.push(`${path}?month=${e.target.value}`)}
    >
      {months.map((m) => <option key={key(m)} value={key(m)}>{monthName(m.year, m.month)}</option>)}
    </NativeSelect>
  );
}
