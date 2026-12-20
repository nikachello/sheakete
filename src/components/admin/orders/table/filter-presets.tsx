"use client";

import { Segmented } from "@/components/admin/ui/segmented";

import { ColumnFiltersState } from "@tanstack/react-table";
import type { OrderStatus } from "@prisma-client";
import { STAGE_LABELS } from "@/lib/orders/stages";

export type FilterPreset = {
  id: string;
  label: string;
  filters: ColumnFiltersState;
  description?: string;
};

/**
 * One tab per stage an order can be in on this page (leads live on the leads page), so the
 * stage tabs always add up to "ყველა". Every order sits in exactly one of them.
 */
const ORDER_PAGE_STAGES: readonly OrderStatus[] = ["CONFIRMED", "SHIPPED", "DELIVERED", "REFUSED", "RETURNED", "CANCELLED"];

const STAGE_DESCRIPTIONS: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: "დადასტურებული შეკვეთები გასაგზავნად",
  SHIPPED: "გზაში მყოფი შეკვეთები",
  DELIVERED: "წარმატებით მიტანილი შეკვეთები",
  REFUSED: "კლიენტმა ადგილზე უარი თქვა",
  RETURNED: "მიტანის შემდეგ დაბრუნებული შეკვეთები",
  CANCELLED: "გაგზავნამდე გაუქმებული შეკვეთები",
};

const stagePreset = (status: OrderStatus): FilterPreset => ({
  id: `stage-${status}`,
  label: STAGE_LABELS[status],
  filters: [{ id: "status", value: status }],
  description: STAGE_DESCRIPTIONS[status],
});

/** Views that cut across stages; they go under "მეტი". */
export const filterPresets: FilterPreset[] = [
  ...ORDER_PAGE_STAGES.map(stagePreset),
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

/**
 * The tabs to show: the fixed ones plus a tab for any other stage that orders are in
 * (old data, say), so no order is left out of every stage tab.
 */
export function presetsFor(orders: readonly { status: string }[]): FilterPreset[] {
  const extra = [...new Set(orders.map((o) => o.status as OrderStatus))]
    .filter((s) => !ORDER_PAGE_STAGES.includes(s) && s in STAGE_LABELS)
    .map(stagePreset);
  if (extra.length === 0) return filterPresets;
  const stages = ORDER_PAGE_STAGES.length;
  return [...filterPresets.slice(0, stages), ...extra, ...filterPresets.slice(stages)];
}

export function getPresetFilters(presetId: string): ColumnFiltersState {
  if (presetId.startsWith("stage-")) return [{ id: "status", value: presetId.slice("stage-".length) }];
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

/** How many orders each status-based tab holds (date tabs have no count). */
export function presetCounts(orders: readonly { status: string; paymentStatus: string }[]): Record<string, number> {
  const counts: Record<string, number> = { all: orders.length };
  for (const p of presetsFor(orders)) {
    if (p.filters.length === 0) continue;
    counts[p.id] = orders.filter((o) =>
      p.filters.every((f) => (o as Record<string, unknown>)[f.id] === f.value)).length;
  }
  return counts;
}

export function PresetFilters({
  presets = filterPresets,
  activePreset,
  onPresetChange,
  counts = {},
}: {
  presets?: FilterPreset[];
  activePreset: string | null;
  onPresetChange: (presetId: string | null) => void;
  /** Orders per tab; replaces the stat cards that used to sit above the table. */
  counts?: Record<string, number>;
}) {
  return (
    <Segmented
      label="შეკვეთების ხედები"
      // "ყველა" and the six stages; the cross-cutting views go under "მეტი".
      visible={1 + presets.filter((p) => p.id.startsWith("stage-")).length}
      value={activePreset ?? "all"}
      onChange={(v) => onPresetChange(v === "all" ? null : v)}
      options={[
        { value: "all", label: "ყველა", count: counts.all },
        ...presets.map((p) => ({ value: p.id, label: p.label, title: p.description, count: counts[p.id] })),
      ]}
    />
  );
}
