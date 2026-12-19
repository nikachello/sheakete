import type { LeadOutcomes } from "@/services/leads/lead-outcomes.service";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";

/** Confirmed vs cancelled over the last days, and why leads were lost. */
export function LeadOutcomesCard({ outcomes: o }: { outcomes: LeadOutcomes }) {
  const max = Math.max(1, ...o.reasons.map((r) => r.count));
  return (
    <Card>
      <CardHeaderRow title={`ბოლო ${o.days} დღის ლიდები`} />
      <CardContent className="grid gap-5 md:grid-cols-2">
        <div className="space-y-1">
          <p className="text-stat font-bold tabular-nums">{o.rate == null ? "—" : `${o.rate.toFixed(0)}%`}</p>
          <p className="text-zinc-700">დადასტურდა გადაწყვეტილი ლიდებიდან</p>
          <p className="text-caption text-zinc-500">
            {o.total} ლიდი · {o.confirmed} დადასტურდა · {o.cancelled} გაუქმდა{o.open > 0 && ` · ${o.open} ჯერ დასარეკია`}
          </p>
        </div>
        <div>
          <p className="mb-2 text-caption text-zinc-500">რატომ გაუქმდა</p>
          {o.reasons.length === 0 ? (
            <p className="text-zinc-500">გაუქმებული ლიდი არ არის.</p>
          ) : (
            <ul className="space-y-1.5">
              {o.reasons.map((r) => (
                <li key={r.reason} className="grid grid-cols-[9rem_1fr_2rem] items-center gap-2">
                  <span className="truncate">{r.reason}</span>
                  <span className="h-1.5 rounded-full bg-zinc-100">
                    <span className="block h-1.5 rounded-full bg-zinc-900" style={{ width: `${(r.count / max) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-zinc-600">{r.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
