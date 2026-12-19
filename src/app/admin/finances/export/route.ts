import { isAdmin } from "@/lib/admin-auth";
import { parseYearMonth } from "@/lib/months";
import { toCsv } from "@/lib/csv";
import { EXPORT_HEADER, monthMoneyRows } from "@/services/financial/month-export.service";

export const dynamic = "force-dynamic";

/** GET /admin/finances/export?month=2026-12 → one month's money movements as CSV. */
export async function GET(request: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const month = new URL(request.url).searchParams.get("month") ?? undefined;
  const { year, month: m, rows } = await monthMoneyRows(parseYearMonth(month));
  const name = `sheakete-${year}-${String(m).padStart(2, "0")}.csv`;
  return new Response(toCsv(EXPORT_HEADER, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
