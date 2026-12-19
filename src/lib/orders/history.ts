// Client-safe vocabulary for the order history timeline.
import type { OrderEventKind } from "@prisma-client";

// "admin" (before personal logins), "website", "system", or the name of the person who did it.
export type OrderActor = string;

export const EVENT_KIND_LABELS: Record<OrderEventKind, string> = {
  CREATED: "შეიქმნა",
  STAGE_CHANGED: "სტატუსი შეიცვალა",
  STAGE_UNDONE: "უკან დაბრუნდა",
  EDITED: "მონაცემები შეიცვალა",
  SETTLED: "კურიერმა ჩარიცხა",
};

export const ACTOR_LABELS: Record<string, string> = {
  admin: "ადმინი",
  website: "საიტი",
  system: "სისტემა",
};

/** Fields whose edits are worth showing, with their Georgian names. */
export const TRACKED_FIELD_LABELS = {
  customerName: "სახელი",
  customerPhone: "ტელეფონი",
  city: "ქალაქი",
  address: "მისამართი",
  parcelWeightKg: "წონა (კგ)",
  expressDelivery: "ექსპრესი",
  productId: "პროდუქტის ID",
  productTitle: "პროდუქტი",
  comboDetails: "კომბო",
  quantity: "რაოდენობა",
  expectedPrice: "ფასი",
  productCost: "თვითღირებულება (ერთ.)",
  shippingFee: "მიწოდება",
  additionalCosts: "დამატებითი ხარჯი",
  cashCollected: "გადაიხადა",
  actualPaidPrice: "კურიერი ჩარიცხავს",
  deliveredQuantity: "დაიტოვა (ერთ.)",
  returnFee: "დაბრუნების საფასური",
  notes: "შენიშვნა",
} as const;

export type TrackedField = keyof typeof TRACKED_FIELD_LABELS;
export const TRACKED_FIELDS = Object.keys(TRACKED_FIELD_LABELS) as TrackedField[];

/** { field: [before, after] } for every tracked field that changed. */
export type FieldChanges = Partial<Record<TrackedField, [unknown, unknown]>>;

export function diffFields(
  before: Partial<Record<TrackedField, unknown>>,
  after: Partial<Record<TrackedField, unknown>>,
): FieldChanges {
  const changes: FieldChanges = {};
  for (const field of TRACKED_FIELDS) {
    if (!(field in after)) continue;
    const a = before[field] ?? null;
    const b = after[field] ?? null;
    if (a !== b) changes[field] = [a, b];
  }
  return changes;
}

/** Shape of OrderEvent.data. Every key is optional; the UI renders what is there. */
export interface OrderEventData {
  backfilled?: boolean;
  changes?: FieldChanges;
  followUpAt?: string;     // ISO; formatted in the viewer's timezone
  remittanceId?: string;
  amount?: number;
  reason?: string;         // cancel reason, as picked or typed
}
