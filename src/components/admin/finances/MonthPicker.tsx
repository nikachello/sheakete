"use client";

import { useRouter } from "next/navigation";
import { monthKey as key, monthName } from "@/lib/months";

export function MonthPicker({ months, selected }: { months: { year: number; month: number }[]; selected: { year: number; month: number } }) {
  const router = useRouter();
  return (
    <select
      className="h-9 rounded-md border bg-white px-3 text-sm"
      value={key(selected)}
      onChange={(e) => router.push(`/admin/finances?month=${e.target.value}`)}
    >
      {months.map((m) => <option key={key(m)} value={key(m)}>{monthName(m.year, m.month)}</option>)}
    </select>
  );
}
