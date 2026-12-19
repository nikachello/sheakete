// Who to call next. Pure, so the order can be tested without a database.

export type QueueLead = {
  id: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  followUpAt: Date | null;
};

export type QueueReason = "callback" | "new" | "retry";

export type QueuedLead<T> = { lead: T; reason: QueueReason; since: Date };

/** When an unanswered lead should be tried again. */
export const retryAt = (lead: QueueLead, retryMinutes: number) =>
  new Date(lead.updatedAt.getTime() + retryMinutes * 60_000);

/**
 * The call order: call-backs that are due (most overdue first), then new
 * leads (longest waiting first), then unanswered leads whose retry time has
 * come. Everything else is "later", with the time it comes back.
 */
export function buildCallQueue<T extends QueueLead>(
  leads: T[],
  now: Date,
  retryMinutes: number,
): { due: QueuedLead<T>[]; later: QueuedLead<T>[] } {
  const callbacks: QueuedLead<T>[] = [];
  const fresh: QueuedLead<T>[] = [];
  const retries: QueuedLead<T>[] = [];
  const later: QueuedLead<T>[] = [];

  for (const lead of leads) {
    if (lead.status === "CALLBACK") {
      const at = lead.followUpAt ?? lead.updatedAt;
      (at <= now ? callbacks : later).push({ lead, reason: "callback", since: at });
    } else if (lead.status === "PENDING") {
      fresh.push({ lead, reason: "new", since: lead.createdAt });
    } else if (lead.status === "NO_ANSWER") {
      const at = retryAt(lead, retryMinutes);
      (at <= now ? retries : later).push({ lead, reason: "retry", since: at });
    }
  }

  const bySince = (a: QueuedLead<T>, b: QueuedLead<T>) => a.since.getTime() - b.since.getTime();
  return {
    due: [...callbacks.sort(bySince), ...fresh.sort(bySince), ...retries.sort(bySince)],
    later: later.sort(bySince),
  };
}

/** The call script with the lead's details filled in: {name}, {product}, {price}, {city}. */
export function fillScript(
  script: string,
  v: { name: string; product?: string | null; price?: string | null; city?: string | null },
): string {
  return script
    .replaceAll("{name}", v.name)
    .replaceAll("{product}", v.product || "პროდუქტი")
    .replaceAll("{price}", v.price || "")
    .replaceAll("{city}", v.city || "");
}
