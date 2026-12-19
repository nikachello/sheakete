import { LeadsStats, LeadStatCard } from "@/types/leads";

/** What the 30-day outcomes card below the table already shows: one confirmation rate on the page. */
interface Outcomes {
  days: number;
  rate: number | null;
  confirmed: number;
  cancelled: number;
}

/**
 * The four figures above the Leads table. "To call" is exactly the table's
 * first tab (new + no answer + call-backs), so the card and the tab agree.
 */
export function leadsStatsToCards(stats: LeadsStats, outcomes: Outcomes): LeadStatCard[] {
  const callbacks = stats.callbacksDue + stats.callbacksLater;
  const toCall = stats.fresh + stats.noAnswer + callbacks;
  return [
    {
      id: "to-call",
      title: "დასარეკი ლიდები",
      value: String(toCall),
      description: toCall === 0
        ? "ყველა ლიდი დამუშავებულია"
        : `${stats.fresh} ახალი · ${stats.noAnswer} არ პასუხობს · ${callbacks} გადასარეკი`,
    },
    {
      id: "callbacks-due",
      title: "გადარეკვის დრო მოვიდა",
      value: String(stats.callbacksDue),
      description: stats.callbacksLater > 0 ? `კიდევ ${stats.callbacksLater} დაგეგმილია მოგვიანებით` : "მოგვიანებით დაგეგმილი არ არის",
      tone: stats.callbacksDue > 0 ? "critical" : "default",
    },
    {
      id: "today-leads",
      title: "დღეს შემოსული ლიდები",
      value: String(stats.today),
      description: `გუშინ იყო ${stats.yesterday}`,
    },
    {
      id: "confirmation-rate",
      title: `დადასტურება, ბოლო ${outcomes.days} დღე`,
      value: outcomes.rate == null ? "—" : `${outcomes.rate.toFixed(0)}%`,
      description: outcomes.rate == null
        ? "გადაწყვეტილი ლიდი ჯერ არ არის"
        : `${outcomes.confirmed} დადასტურდა · ${outcomes.cancelled} გაუქმდა`,
    },
  ];
}
