import { formatMoney } from "@/lib/money";
import { monthName } from "@/lib/months";

type Row = { year: number; month: number; partial: boolean; revenue: number; netProfit: number };

const W = 640;
const H = 200;
const PAD = { top: 12, right: 8, bottom: 28, left: 8 };

/**
 * Revenue and net profit per month, oldest on the left. Plain SVG so it
 * renders on the server with no chart library. Needs two months to show a trend.
 */
export function MonthlyTrend({ rows }: { rows: Row[] }) {
  if (rows.length < 2) {
    return <p className="text-body text-zinc-500">გრაფიკი მეორე თვიდან გამოჩნდება.</p>;
  }

  const max = Math.max(1, ...rows.map((r) => r.revenue), ...rows.map((r) => r.netProfit));
  const min = Math.min(0, ...rows.map((r) => r.netProfit));
  const plotH = H - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + ((max - v) / (max - min)) * plotH;
  const slot = (W - PAD.left - PAD.right) / rows.length;
  const bar = Math.min(28, slot / 3);

  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-3xl" role="img" aria-label="შემოსავალი და წმინდა მოგება თვეების მიხედვით">
        <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="#d4d4d8" />
        {rows.map((r, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const label = `${monthName(r.year, r.month)}${r.partial ? " (მიმდინარე)" : ""}`;
          return (
            <g key={`${r.year}-${r.month}`}>
              <rect x={cx - bar - 1} y={y(r.revenue)} width={bar} height={Math.max(0, y(0) - y(r.revenue))} fill="#d4d4d8" opacity={r.partial ? 0.6 : 1}>
                <title>{`${label} — შემოსავალი ${formatMoney(r.revenue)}`}</title>
              </rect>
              <rect
                x={cx + 1}
                y={r.netProfit >= 0 ? y(r.netProfit) : y(0)}
                width={bar}
                height={Math.abs(y(r.netProfit) - y(0))}
                fill={r.netProfit >= 0 ? "#18181b" : "#b91c1c"}
                opacity={r.partial ? 0.6 : 1}
              >
                <title>{`${label} — წმინდა მოგება ${formatMoney(r.netProfit)}`}</title>
              </rect>
              <text x={cx} y={H - 10} textAnchor="middle" fontSize="12" fill="#71717a">
                {monthName(r.year, r.month).slice(0, 3)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap gap-4 text-caption text-zinc-500">
        <span><span className="mr-1 inline-block size-2 rounded-sm bg-zinc-300" />შემოსავალი</span>
        <span><span className="mr-1 inline-block size-2 rounded-sm bg-zinc-900" />წმინდა მოგება</span>
        <span>მკრთალი = მიმდინარე თვე</span>
      </figcaption>
    </figure>
  );
}
