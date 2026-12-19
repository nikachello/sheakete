import { getLeads, getLeadsStats } from "@/actions/admin/leads-actions";
import { LeadsStatsCards } from "@/components/admin/leads/LeadsStatsCard";
import { LeadsTable } from "@/components/admin/leads/table/Table";
import { leadsStatsToCards } from "@/utils/leads/mapper";
import { Page } from "@/components/admin/ui/page";
import { LeadOutcomesCard } from "@/components/admin/leads/LeadOutcomesCard";
import { getLeadOutcomes } from "@/services/leads/lead-outcomes.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function LeadsPage() {
  // Fetch leads statistics
  const stats = await getLeadsStats();

  // Transform into stat cards
  const statCards = leadsStatsToCards(stats);

  const [leads, outcomes] = await Promise.all([getLeads(), getLeadOutcomes(30)]);

  return (
    <Page title="ლიდები" wide>
      <LeadsStatsCards cards={statCards} />
      <LeadsTable leads={leads} />
      <LeadOutcomesCard outcomes={outcomes} />
    </Page>
  );
}
