import { currentStaff } from "@/lib/admin-auth";
import { canAccess } from "@/lib/staff";
import { parseYearMonth } from "@/lib/months";
import { toCsv } from "@/lib/csv";
import { toXlsx } from "@/lib/xlsx";
import { accountantPack } from "@/services/financial/accountant-pack.service";
import { EXPORT_HEADER, monthMoneyRows } from "@/services/financial/month-export.service";

export const dynamic = "force-dynamic";

/**
 * GET /admin/finances/export?month=2026-12 → one month's money movements as CSV.
 * With &format=xlsx → the accountant's workbook: summary, money, orders, courier transfers, expenses, stock.
 */
export async function GET(request: Request) {
  const viewer = await currentStaff();
  if (!viewer || !canAccess(viewer.role, "finances")) return new Response("Unauthorized", { status: 401 });
  const params = new URL(request.url).searchParams;
  const month = params.get("month") ?? undefined;
  if (params.get("format") === "xlsx") {
    const pack = await accountantPack(parseYearMonth(month));
    return new Response(new Uint8Array(toXlsx(pack.sheets)), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="sheakete-${pack.year}-${String(pack.month).padStart(2, "0")}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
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
