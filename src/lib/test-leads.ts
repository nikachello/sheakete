// Test leads: an order placed to check that the site works, under a name that
// starts with "test" or "ტესტ" ("TEST Nika", "ტესტი"). They show in the lists
// like any lead, so the flow can be tried end to end, but they are not
// business: they stay out of lead counts and confirmation rates, and nothing
// about them is sent to Meta (a fake Lead or Purchase would teach the ad
// algorithm to find more people like the tester).

const TEST_PREFIXES = ["test", "ტესტ"];

export function isTestName(name: string | null | undefined): boolean {
  const n = (name ?? "").trim().toLowerCase();
  return TEST_PREFIXES.some((p) => n.startsWith(p));
}

/** Prisma filter: leave test leads out. Spread into an Order `where`. */
export const NOT_TEST = {
  NOT: TEST_PREFIXES.map((p) => ({ customerName: { startsWith: p, mode: "insensitive" as const } })),
};

/**
 * Leads that came in (typed in or from the site), without test ones. A
 * confirmed site lead keeps its submissionId after its type flips to ORDER.
 */
export const INCOMING_LEADS = {
  OR: [{ type: "LEAD" as const }, { submissionId: { not: null } }],
  ...NOT_TEST,
};
