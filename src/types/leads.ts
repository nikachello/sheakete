import { OrderStatus, PaymentStatus } from "@prisma-client";
import type { LeadMark } from "@/lib/order-flags";

export interface Lead {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  customerName: string;
  customerPhone: string;
  city?: string | null;
  address?: string | null;
  productId?: string | null;
  productTitle?: string | null;
  comboDetails?: string | null;
  expectedPrice: number;
  quantity: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  notes?: string | null;
  /** When to call back (set while status is CALLBACK). */
  followUpAt?: Date | null;
  /** Where one undo goes back to (a cancelled lead can be reopened). */
  previousStatus?: OrderStatus | null;
  /** The number is on the blacklist. */
  blocked?: boolean;
  /** Needs attention: waiting long for a first call, or missed several calls. */
  marks?: LeadMark[];
}

export type { CreateLeadInput } from "@/validations/lead.validation";

/** Counts behind the stat cards on the Leads page. */
export interface LeadsStats {
  /** Never called yet. */
  fresh: number;
  noAnswer: number;
  /** Call-backs whose time has come. */
  callbacksDue: number;
  /** Call-backs planned for later. */
  callbacksLater: number;
  /** Leads that came in today / yesterday (shop time zone). */
  today: number;
  yesterday: number;
}

export interface LeadStatCard {
  id: string;
  title: string;
  value: string;
  description: string;
  tone?: "default" | "critical";
}

export interface StatusBreakdown {
  status: OrderStatus;
  _count: {
    id: number;
  };
}

export interface DailyLeadsData {
  date: Date;
  count: number;
}

export interface LeadsAnalytics {
  statusBreakdown: StatusBreakdown[];
  dailyLeads: DailyLeadsData[];
}
