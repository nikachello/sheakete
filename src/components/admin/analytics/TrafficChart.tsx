"use client";

import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import type { DailyTraffic } from "@/services/analytics/site-analytics.service";

const AXIS = { fontSize: 12, fill: "#71717a" };

/** Two thin lines, no fills and no legend (the card header has the key). */
export function TrafficChart({ data }: { data: DailyTraffic[] }) {
  return (
    <div className="h-56 w-full" role="img" aria-label="უნიკალური ვიზიტორები და სესიები დღეების მიხედვით">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid stroke="#f4f4f5" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`} tick={AXIS} tickLine={false} axisLine={{ stroke: "#e4e4e7" }} />
          <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e4e4e7", boxShadow: "none" }}
            labelStyle={{ color: "#71717a" }}
          />
          <Line type="linear" dataKey="sessions" name="სესია" stroke="#a1a1aa" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          <Line type="linear" dataKey="visitors" name="უნიკალური ვიზიტორი" stroke="#18181b" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
