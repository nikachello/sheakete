import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Roles and what each may open. Kept free of the database and of `next/*`
// so pages, actions, the sidebar and tests share one table.

export type Role = "OWNER" | "MANAGER" | "OPERATOR" | "WAREHOUSE" | "ACCOUNTANT";
export type StaffRole = Exclude<Role, "OWNER">;

export const SECTIONS = [
  "today", "calls", "leads", "orders", "customers", "sms", "remittances", "stocks", "purchases",
  "finances", "expenses", "analytics", "tracking", "settings", "staff",
] as const;
export type Section = (typeof SECTIONS)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "მფლობელი",
  MANAGER: "მენეჯერი",
  OPERATOR: "ოპერატორი",
  WAREHOUSE: "საწყობი",
  ACCOUNTANT: "ბუღალტერი",
};

/** One line per role for the staff page. */
export const ROLE_HINTS: Record<StaffRole, string> = {
  MANAGER: "ყველაფერი, გარდა თანამშრომლებისა და პარამეტრებისა",
  OPERATOR: "ზარები, ლიდები, შეკვეთები, მყიდველები",
  WAREHOUSE: "შეკვეთები, მარაგი, მყიდველები",
  ACCOUNTANT: "ფინანსები, ხარჯები, კურიერთან ანგარიში, შესყიდვები, შეკვეთები, მყიდველები",
};

export const STAFF_ROLES: StaffRole[] = ["MANAGER", "OPERATOR", "WAREHOUSE", "ACCOUNTANT"];

// The first section of each list is where that role lands after signing in.
const ACCESS: Record<Role, readonly Section[]> = {
  OWNER: SECTIONS,
  MANAGER: SECTIONS.filter((s) => s !== "staff" && s !== "settings"),
  OPERATOR: ["calls", "leads", "orders", "customers"],
  WAREHOUSE: ["orders", "stocks", "customers"],
  ACCOUNTANT: ["finances", "expenses", "remittances", "purchases", "orders", "customers"],
};

export function sectionsFor(role: Role): readonly Section[] {
  return ACCESS[role];
}

export function canAccess(role: Role, section: Section): boolean {
  return ACCESS[role].includes(section);
}

/** Where a role lands after signing in: the first screen it may open. */
export function homePath(role: Role): string {
  return `/admin/${ACCESS[role][0]}`;
}

export const OWNER_NAME = "მფლობელი";
export const MIN_PASSWORD_LENGTH = 8;

/** Sign-in names are matched without case or outer spaces. */
export function nameKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

// scrypt with a per-password salt: "scrypt$<salt>$<hash>", both base64url.
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${scryptSync(password, salt, 32).toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash, extra] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash || extra !== undefined) return false;
  const expected = Buffer.from(hash, "base64url");
  if (expected.length === 0) return false;
  const actual = scryptSync(password, Buffer.from(salt, "base64url"), expected.length);
  return timingSafeEqual(expected, actual);
}
