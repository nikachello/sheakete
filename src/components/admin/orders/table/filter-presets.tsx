"use client";

import { Segmented } from "@/components/admin/ui/segmented";

import { ColumnFiltersState } from "@tanstack/react-table";

export type FilterPreset = {
  id: string;
  label: string;
  filters: ColumnFiltersState;
  description?: string;
};

export const filterPresets: FilterPreset[] = [
  {
    id: "pending-orders",
    label: "მოსალოდნელი",
    filters: [{ id: "status", value: "PENDING" }],
    description: "ახალი შეკვეთები რომლებიც ელოდება დადასტურებას",
  },
  {
    id: "confirmed-orders",
    label: "დადასტურებული",
    filters: [{ id: "status", value: "CONFIRMED" }],
    description: "დადასტურებული შეკვეთები გასაგზავნად",
  },
  {
    id: "shipped-orders",
    label: "გაგზავნილი",
    filters: [{ id: "status", value: "SHIPPED" }],
    description: "გზაში მყოფი შეკვეთები",
  },
  {
    id: "delivered-orders",
    label: "მიტანილი",
    filters: [{ id: "status", value: "DELIVERED" }],
    description: "წარმატებით მიტანილი შეკვეთები",
  },
  {
    id: "awaiting-payment",
    label: "გადახდის მოლოდინში",
    filters: [
      { id: "paymentStatus", value: "AWAITING_COLLECTION" },
      { id: "status", value: "DELIVERED" },
    ],
    description: "მიტანილი მაგრამ გადაუხდელი",
  },
  {
    id: "collected-not-remitted",
    label: "შეგროვებული",
    filters: [{ id: "paymentStatus", value: "COLLECTED" }],
    description: "თანხა შეგროვებულია მაგრამ არ არის გადარიცხული",
  },
  {
    id: "problem-orders",
    label: "პრობლემური",
    filters: [{ id: "status", value: "NO_ANSWER" }],
    description: "უპასუხო ზარები და სხვა პრობლემები",
  },
  {
    id: "returns",
    label: "დაბრუნებები",
    filters: [{ id: "status", value: "RETURNED" }],
    description: "დაბრუნებული შეკვეთები",
  },
  {
    id: "cancelled",
    label: "გაუქმებული",
    filters: [{ id: "status", value: "CANCELLED" }],
    description: "გაუქმებული შეკვეთები",
  },
  {
    id: "today",
    label: "დღეს",
    filters: [],
    description: "დღეს შექმნილი შეკვეთები",
  },
  {
    id: "this-week",
    label: "ამ კვირაში",
    filters: [],
    description: "ამ კვირის შეკვეთები",
  },
];

export function getPresetFilters(presetId: string): ColumnFiltersState {
  const preset = filterPresets.find((p) => p.id === presetId);
  if (!preset) return [];

  switch (presetId) {
    case "today": {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return [{ id: "createdAt", value: [today, undefined] }];
    }
    case "this-week": {
      const today = new Date();
      const weekStart = new Date(today);
      weekStart.setDate(today.getDate() - today.getDay());
      weekStart.setHours(0, 0, 0, 0);
      return [{ id: "createdAt", value: [weekStart, undefined] }];
    }
    default:
      return preset.filters;
  }
}

/** The preset tabs: "ყველა" plus every preset; the first few are visible, the rest under "მეტი". */
/** How many orders each status-based tab holds (date tabs have no count). */
export function presetCounts(orders: readonly { status: string; paymentStatus: string }[]): Record<string, number> {
  const counts: Record<string, number> = { all: orders.length };
  for (const p of filterPresets) {
    if (p.filters.length === 0) continue;
    counts[p.id] = orders.filter((o) =>
      p.filters.every((f) => (o as Record<string, unknown>)[f.id] === f.value)).length;
  }
  return counts;
}

export function PresetFilters({
  activePreset,
  onPresetChange,
  counts = {},
}: {
  activePreset: string | null;
  onPresetChange: (presetId: string | null) => void;
  /** Orders per tab; replaces the stat cards that used to sit above the table. */
  counts?: Record<string, number>;
}) {
  return (
    <Segmented
      label="შეკვეთების ხედები"
      visible={6}
      value={activePreset ?? "all"}
      onChange={(v) => onPresetChange(v === "all" ? null : v)}
      options={[
        { value: "all", label: "ყველა", count: counts.all },
        ...filterPresets.map((p) => ({ value: p.id, label: p.label, title: p.description, count: counts[p.id] })),
      ]}
    />
  );
}
