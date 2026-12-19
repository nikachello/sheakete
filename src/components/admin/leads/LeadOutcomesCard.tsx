import type { LeadOutcomes } from "@/services/leads/lead-outcomes.service";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";

/** Confirmed vs cancelled among the leads of a period, against the period before, and why leads were lost. */
export function LeadOutcomesCard({ outcomes: o, previous, title, description, actions }: {
  outcomes: LeadOutcomes;
  /** The equally long stretch before; null when no lead came in then. */
  previous?: LeadOutcomes | null;
  title?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const points = o.rate != null && previous?.rate != null ? o.rate - previous.rate : null;
  const max = Math.max(1, ...o.reasons.map((r) => r.count));
  return (
    <Card>
      <CardHeaderRow title={title ?? `ბოლო ${o.days} დღის ლიდები`} description={description} actions={actions} />
      <CardContent className="grid gap-5 md:grid-cols-2">
        <div className="space-y-1">
          <p className="text-stat font-bold tabular-nums">{o.rate == null ? "—" : `${o.rate.toFixed(0)}%`}</p>
          <p className="text-zinc-700">დადასტურდა გადაწყვეტილი ლიდებიდან</p>
          <p className="text-caption text-zinc-500">
            {o.total} ლიდი · {o.confirmed} დადასტურდა · {o.cancelled} გაუქმდა{o.open > 0 && ` · ${o.open} ჯერ დასარეკია`}
          </p>
          {previous && (
            <p className="text-caption text-zinc-500">
              წინა პერიოდში: {previous.rate == null ? "—" : `${previous.rate.toFixed(0)}%`} ({previous.total} ლიდი)
              {points != null && Math.abs(points) >= 0.5 && (
                <span className={points > 0 ? "text-green-700" : "text-red-700"}>
                  {" "}{points > 0 ? "+" : "−"}{Math.abs(points).toFixed(0)} პუნქტი
                </span>
              )}
            </p>
          )}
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
