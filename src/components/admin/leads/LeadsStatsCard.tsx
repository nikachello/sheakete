import { LeadStatCard } from "@/types/leads";
import { Stat, StatGrid } from "@/components/admin/ui/stat";

interface LeadsStatsCardsProps {
  cards: LeadStatCard[];
  className?: string;
}

export function LeadsStatsCards({ cards, className }: LeadsStatsCardsProps) {
  return (
    <StatGrid className={className}>
      {cards.map((card) => (
        <Stat key={card.id} label={card.title} value={card.value} hint={card.description} tone={card.tone} />
      ))}
    </StatGrid>
  );
}
