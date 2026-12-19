// Phone numbers the shop no longer sends parcels to. Stored as one JSON row;
// a blocked number can still leave a request, it is only marked everywhere.
// Pure helpers, no database.

import { phoneKey } from "./customers";

export interface BlockedCustomer {
  /** The 9 digits of the number (see phoneKey). */
  phone: string;
  note: string;
  /** ISO time it was blocked. */
  at: string;
}

/** Reads the stored list, dropping anything malformed. */
export function parseBlocklist(value: unknown): BlockedCustomer[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) =>
    v && typeof v === "object" && typeof v.phone === "string" && phoneKey(v.phone) === v.phone
      ? [{ phone: v.phone, note: typeof v.note === "string" ? v.note : "", at: typeof v.at === "string" ? v.at : "" }]
      : [],
  );
}

export function findBlocked(list: readonly BlockedCustomer[], phone: string | null | undefined): BlockedCustomer | null {
  const key = phoneKey(phone);
  return key ? list.find((b) => b.phone === key) ?? null : null;
}

/** The list with the number blocked (or its note replaced). */
export function withBlocked(list: readonly BlockedCustomer[], phone: string, note: string, now: Date): BlockedCustomer[] {
  const key = phoneKey(phone);
  if (!key) throw new Error("ტელეფონის ნომერი არასწორია");
  return [...list.filter((b) => b.phone !== key), { phone: key, note: note.trim().slice(0, 300), at: now.toISOString() }];
}

export function withoutBlocked(list: readonly BlockedCustomer[], phone: string): BlockedCustomer[] {
  const key = phoneKey(phone);
  return list.filter((b) => b.phone !== key);
}
