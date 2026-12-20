// Attention flags for the orders and leads tables: pure rules over already-loaded
// rows (no database). They use the same limits as the Today screen (settings),
// so a row flagged here is the same row the Today screen calls late.
import type { OrderStatus } from "@prisma-client";
import { daysBetween, hoursBetween } from "@/lib/time";
import { ageLabel, type TodayThresholds } from "@/lib/today";

export type OrderFlagKind = "toShip" | "late" | "unpaid";

export interface OrderFlag {
  kind: OrderFlagKind;
  /** Short text on the row, e.g. "6 დღე გზაში". */
  label: string;
  /** Hover text: why the row is flagged. */
  title: string;
}

export const ORDER_FLAG_NAMES: Record<OrderFlagKind, string> = {
  toShip: "გასაგზავნია",
  late: "დაგვიანებული",
  unpaid: "გადახდა აკლია",
};

type FlagOrder = {
  status: OrderStatus;
  updatedAt: Date;
  deliveredAt: Date | null;
  remittanceId: string | null;
};

/**
 * What needs the owner on one order:
 * - toShip: confirmed longer than `shipWithinHours` and still not shipped;
 * - late: with the courier longer than `transitAlertDays` and not delivered;
 * - unpaid: delivered longer than `remittanceAlertDays` ago and in no courier transfer yet.
 * `confirmedAt` / `shippedAt` come from the order history; rows older than the
 * history fall back to their last change.
 */
export function orderFlags(
  order: FlagOrder,
  dates: { confirmedAt?: Date; shippedAt?: Date },
  t: Pick<TodayThresholds, "shipWithinHours" | "transitAlertDays" | "remittanceAlertDays">,
  now: Date,
): OrderFlag[] {
  if (order.status === "CONFIRMED") {
    const since = dates.confirmedAt ?? order.updatedAt;
    if (hoursBetween(since, now) > t.shipWithinHours) {
      return [{
        kind: "toShip",
        label: `${ageLabel(since, now)} არ გაგზავნილა`,
        title: `${ORDER_FLAG_NAMES.toShip}: დადასტურდა ${ageLabel(since, now)} წინ, ზღვარი ${t.shipWithinHours} სთ`,
      }];
    }
  }
  if (order.status === "SHIPPED") {
    const since = dates.shippedAt ?? order.updatedAt;
    if (daysBetween(since, now) > t.transitAlertDays) {
      return [{
        kind: "late",
        label: `${ageLabel(since, now)} გზაში`,
        title: `${ORDER_FLAG_NAMES.late}: კურიერთანაა ${ageLabel(since, now)}, ზღვარი ${t.transitAlertDays} დღე`,
      }];
    }
  }
  if (order.status === "DELIVERED" && !order.remittanceId) {
    const since = order.deliveredAt ?? order.updatedAt;
    if (daysBetween(since, now) > t.remittanceAlertDays) {
      return [{
        kind: "unpaid",
        label: ORDER_FLAG_NAMES.unpaid,
        title: `${ORDER_FLAG_NAMES.unpaid}: მიტანილია ${ageLabel(since, now)} წინ და კურიერს ჯერ არ ჩაურიცხავს, ზღვარი ${t.remittanceAlertDays} დღე`,
      }];
    }
  }
  return [];
}

export type LeadMarkKind = "waiting" | "noAnswer";

export interface LeadMark {
  kind: LeadMarkKind;
  label: string;
  title: string;
}

/** Missed calls from which a lead gets the "no answer" mark. */
export const NO_ANSWER_MARK_TRIES = 2;

/**
 * Marks on a lead: a new lead nobody has called for longer than `callWithinMinutes`,
 * and one that missed two or more calls.
 */
export function leadMarks(
  lead: { status: OrderStatus; createdAt: Date },
  tries: number,
  t: Pick<TodayThresholds, "callWithinMinutes">,
  now: Date,
): LeadMark[] {
  const marks: LeadMark[] = [];
  if (lead.status === "PENDING" && hoursBetween(lead.createdAt, now) * 60 > t.callWithinMinutes) {
    marks.push({
      kind: "waiting",
      label: `${ageLabel(lead.createdAt, now)} ელოდება`,
      title: `ჯერ არავის დაურეკავს: შემოვიდა ${ageLabel(lead.createdAt, now)} წინ, ზღვარი ${t.callWithinMinutes} წთ`,
    });
  }
  if (tries >= NO_ANSWER_MARK_TRIES && (lead.status === "NO_ANSWER" || lead.status === "CALLBACK" || lead.status === "PENDING")) {
    marks.push({
      kind: "noAnswer",
      label: `${tries}× არ უპასუხა`,
      title: `${tries}-ჯერ დაურეკეს და არ უპასუხა`,
    });
  }
  return marks;
}
