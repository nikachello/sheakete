import type { LeadOutcomes } from "@/services/leads/lead-outcomes.service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Confirmed vs cancelled over the last days, and why leads were lost. */
export function LeadOutcomesCard({ outcomes: o }: { outcomes: LeadOutcomes }) {
  const max = Math.max(1, ...o.reasons.map((r) => r.count));
  return (
    <Card>
      <CardHeader>
        <CardTitle>ბოლო {o.days} დღის ლიდები</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-2">
        <div className="space-y-1 text-sm">
          <p className="text-3xl font-bold">{o.rate == null ? "—" : `${o.rate.toFixed(0)}%`}</p>
          <p className="text-zinc-600">დადასტურდა გადაწყვეტილი ლიდებიდან</p>
          <p className="text-zinc-500">
            {o.total} ლიდი · {o.confirmed} დადასტურდა · {o.cancelled} გაუქმდა · {o.open} ჯერ ღიაა
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">რატომ გაუქმდა</p>
          {o.reasons.length === 0 ? (
            <p className="text-sm text-zinc-500">გაუქმებული ლიდი არ არის.</p>
          ) : (
            <ul className="space-y-1.5">
              {o.reasons.map((r) => (
                <li key={r.reason} className="grid grid-cols-[9rem_1fr_2rem] items-center gap-2 text-sm">
                  <span className="truncate">{r.reason}</span>
                  <span className="h-2 rounded bg-zinc-100">
                    <span className="block h-2 rounded bg-zinc-700" style={{ width: `${(r.count / max) * 100}%` }} />
                  </span>
                  <span className="text-right text-zinc-600">{r.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
