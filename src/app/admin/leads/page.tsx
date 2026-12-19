import { getLeads, getLeadsStats } from "@/actions/admin/leads-actions";
import { LeadsStatsCards } from "@/components/admin/leads/LeadsStatsCard";
import { LeadsTable } from "@/components/admin/leads/table/Table";
import { leadsStatsToCards } from "@/utils/leads/mapper";
import { Page } from "@/components/admin/ui/page";
import { LeadOutcomesCard } from "@/components/admin/leads/LeadOutcomesCard";
import { getLeadOutcomes } from "@/services/leads/lead-outcomes.service";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "ლიდები" };

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function LeadsPage() {
  const [stats, leads, outcomes] = await Promise.all([getLeadsStats(), getLeads(), getLeadOutcomes(30)]);

  return (
    <Page title="ლიდები" wide>
      <LeadsStatsCards cards={leadsStatsToCards(stats, outcomes)} />
      <LeadsTable leads={leads} />
      <LeadOutcomesCard outcomes={outcomes} />
    </Page>
  );
}
