import { z } from "zod";

const money = z.number().finite().nonnegative().max(10_000_000);
const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : null));

export const purchaseSchema = z.object({
  supplier: optionalText(200),
  shippingMode: z.enum(["AIR", "LAND", "SEA"]),
  orderedAt: z.coerce.date(),
  expectedAt: z.coerce.date().nullable().optional(),
  notes: optionalText(2000),
  lines: z
    .array(z.object({
      productId: z.string().min(1).max(128),
      productTitle: z.string().trim().min(1).max(300),
      quantity: z.number().int().positive().max(1_000_000),
      unitPrice: money,
    }))
    .min(1, "დაამატეთ მინიმუმ ერთი პროდუქტი"),
  costs: z
    .array(z.object({
      kind: z.enum(["FREIGHT", "CUSTOMS", "OTHER"]),
      amount: money,
      note: optionalText(300),
    }))
    .default([]),
});

export type PurchaseInput = z.input<typeof purchaseSchema>;
export type PurchaseData = z.output<typeof purchaseSchema>;

export const receiveSchema = z.object({
  receivedAt: z.coerce.date(),
  /** lineId → units counted on arrival. */
  received: z.record(z.string(), z.number().int().nonnegative().max(1_000_000)),
});

export const purchasePaymentSchema = z.object({
  amount: money.refine((n) => n > 0, "თანხა უნდა იყოს 0-ზე მეტი"),
  payer: z.enum(["COMPANY", "FOUNDER"]),
  paidAt: z.coerce.date(),
  note: optionalText(300),
});
