import { pageAccess } from "@/lib/admin-auth";
import { getLeads, getLeadsStats } from "@/actions/admin/leads-actions";
import { LeadsStatsCards } from "@/components/admin/leads/LeadsStatsCard";
import { LeadsTable } from "@/components/admin/leads/table/Table";
import { leadsStatsToCards } from "@/utils/leads/mapper";
import { Page } from "@/components/admin/ui/page";
import { LeadOutcomesCard } from "@/components/admin/leads/LeadOutcomesCard";
import { PeriodPicker } from "@/components/admin/finances/PeriodPicker";
import { getLeadOutcomes } from "@/services/leads/lead-outcomes.service";
import { getSettings } from "@/services/settings/settings.service";
import { marksForLeads } from "@/services/orders/order-flags.service";
import { PRESET_LABELS, rangeWindow, resolvePeriod } from "@/lib/periods";
import { dayInZone } from "@/lib/ad-spend";
import { formatDate } from "@/lib/format-date";
import { getBlocklist } from "@/services/customers/blocklist.service";
import { findBlocked } from "@/lib/blocklist";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "ლიდები" };

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function LeadsPage({ searchParams }: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  await pageAccess("leads");
  const now = new Date();
  const [{ timeZone }, params] = await Promise.all([getSettings(), searchParams]);
  // The results card follows the picked period; without one it shows the last 30 days.
  const asked = resolvePeriod({ range: params.range, from: params.from, to: params.to }, now, timeZone);
  const period = asked.kind === "range" ? asked : resolvePeriod({ range: "30d" }, now, timeZone);
  if (period.kind !== "range") throw new Error("unreachable: a preset is always a range");
  const win = rangeWindow(period, now);
  const day = (d: Date) => dayInZone(d, timeZone);
  const lastDay = (end: Date) => new Date(end.getTime() - 1);

  const [stats, leads, last30, outcomes, before, blocklist] = await Promise.all([
    getLeadsStats(),
    getLeads(),
    // The card on top always says "last 30 days", whatever the period below.
    getLeadOutcomes(30, now),
    getLeadOutcomes({ start: win.start, end: win.end }, now),
    getLeadOutcomes({ start: win.compareStart, end: win.compareEnd }, now),
    getBlocklist(),
  ]);
  // Leads that need attention: no first call for too long, or several missed calls.
  const marks = await marksForLeads(leads, now);
  const span = (from: Date, to: Date) =>
    day(from) === day(lastDay(to)) ? formatDate(from) : `${formatDate(from)} – ${formatDate(lastDay(to))}`;

  return (
    <Page title="ლიდები" wide>
      <LeadsStatsCards cards={leadsStatsToCards(stats, last30)} />
      <LeadsTable leads={leads.map((l) => ({
        ...l,
        marks: marks[l.id],
        blocked: blocklist.length ? findBlocked(blocklist, l.customerPhone) != null : undefined,
      }))} />
      <LeadOutcomesCard
        outcomes={outcomes}
        previous={before.total > 0 ? before : null}
        title={period.preset ? `ლიდების შედეგი: ${PRESET_LABELS[period.preset]}` : "ლიდების შედეგი"}
        description={<>
          {span(period.start, period.end)}
          {before.total > 0 ? `, შედარება: ${span(win.compareStart, win.compareEnd)}` : ", წინა პერიოდში ლიდი არ ყოფილა"}
        </>}
        actions={
          <PeriodPicker
            key={period.preset ?? `${day(period.start)}:${day(lastDay(period.end))}`}
            path="/admin/leads" today={day(now)}
            range={{ preset: period.preset, from: day(period.start), to: day(lastDay(period.end)) }}
          />
        }
      />
    </Page>
  );
}
