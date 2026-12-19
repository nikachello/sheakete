import { OrderStatus } from "@prisma-client";
import { z } from "zod";

/** Courier pricing inputs shared by create and confirm. */
export const courierFields = {
  courierLocationId: z.string().min(1).max(64).optional(),
  parcelWeightKg: z.number().positive().finite().max(1000).optional(),
  expressDelivery: z.boolean().optional(),
};

export const createOrderSchema = z.object({
  customerName: z.string().min(2, "Name too short").max(100),
  customerPhone: z
    .string()
    .regex(/^\+995\d{9}$/, "Invalid Georgian phone number"),
  city: z.string().max(100).optional(),
  address: z.string().max(500).optional(),
  ...courierFields,
  productId: z.string().uuid().nullable().optional(),
  productTitle: z.string().max(200).optional(),
  comboDetails: z.string().max(1000).optional(),
  expectedPrice: z.number().positive().finite(),
  quantity: z.number().int().positive().max(1000),
  productCost: z.number().nonnegative().finite(),
  shippingFee: z.number().nonnegative().finite(),
  additionalCosts: z.number().nonnegative().finite(),
  notes: z.string().max(2000).optional(),
});

const note = z.string().trim().max(2000).optional();
const money = z.number().nonnegative().finite();

export const orderDetailsSchema = z.object({
  customerName: z.string().trim().min(2).max(100).optional(),
  city: z.string().trim().max(100).optional(),
  address: z.string().trim().max(500).optional(),
  ...courierFields,
  productId: z.string().max(128).optional(),
  productTitle: z.string().max(300).optional(),
  comboDetails: z.string().max(1000).optional(),
  quantity: z.number().int().positive().max(1000).optional(),
  expectedPrice: z.number().positive().finite().optional(),
  productCost: money.optional(),
  shippingFee: money.optional(),
  additionalCosts: money.optional(),
  notes: z.string().max(2000).optional(),
});

/** Mirrors StageChange in the order engine. */
export const stageChangeSchema = z.discriminatedUnion("to", [
  z.object({ to: z.literal(OrderStatus.NO_ANSWER), note }),
  z.object({ to: z.literal(OrderStatus.CALLBACK), followUpAt: z.coerce.date(), note }),
  z.object({ to: z.literal(OrderStatus.CANCELLED), reason: note }),
  z.object({ to: z.literal(OrderStatus.CONFIRMED), details: orderDetailsSchema.optional() }),
  z.object({ to: z.literal(OrderStatus.SHIPPED) }),
  z.object({
    to: z.literal(OrderStatus.DELIVERED),
    deliveredQuantity: z.number().int().positive().max(1000).optional(),
    cashCollected: money.optional(),
  }),
  z.object({ to: z.literal(OrderStatus.REFUSED), returnFee: money, reason: note }),
  z.object({ to: z.literal(OrderStatus.RETURNED), returnFee: money.optional(), reason: note }),
]);

const nullableText = (max: number) =>
  z.string().trim().max(max).nullable().optional().transform((v) => (v === "" ? null : v));

/** Corrections to an existing order (any stage). Omitted fields stay as they are. */
export const orderEditSchema = z
  .object({
    customerName: z.string().trim().min(2).max(100).optional(),
    customerPhone: z.string().trim().min(9).max(30).optional(),
    city: nullableText(100),
    address: nullableText(500),
    courierLocationId: z.string().min(1).max(64).nullable().optional(),
    courierId: z.string().uuid().nullable().optional(),
    parcelWeightKg: z.number().positive().finite().max(1000).nullable().optional(),
    expressDelivery: z.boolean().optional(),
    productId: z.string().max(128).nullable().optional(),
    productTitle: nullableText(300),
    comboDetails: nullableText(1000),
    quantity: z.number().int().positive().max(1000).optional(),
    expectedPrice: money.optional(),
    productCost: money.optional(),
    shippingFee: money.optional(),
    additionalCosts: money.optional(),
    notes: nullableText(2000),
    cashCollected: money.optional(),
    deliveredQuantity: z.number().int().positive().max(1000).nullable().optional(),
    returnFee: money.optional(),
  })
  .strict();

export type OrderEditInput = z.infer<typeof orderEditSchema>;

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type StageChangeInput = z.infer<typeof stageChangeSchema>;
