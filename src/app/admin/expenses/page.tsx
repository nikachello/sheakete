import { pageAccess } from "@/lib/admin-auth";
import {
  getExpensesByMonth,
  getExpenseStats,
  getFounderLoanBalance,
} from "@/actions/admin/expenses-actions";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Banner } from "@/components/ui/alert";
import { ExpenseList } from "@/components/admin/expenses/expense-list";
import {
  getExpenseBreakdown,
  getExpenseTrends,
} from "@/actions/admin/expenses-analytics-actions";
import { ExpenseForm } from "@/components/admin/expenses/expense-form";
import { ExpenseChart } from "@/components/admin/expenses/expense-chart";
import { PayOwnerDialog } from "@/components/admin/expenses/PayOwnerDialog";
import { Page, EmptyState } from "@/components/admin/ui/page";
import { Stat, StatGrid } from "@/components/admin/ui/stat";

import { getSettings } from "@/services/settings/settings.service";
import { monthRangeInZone } from "@/lib/time";
import { MonthPicker } from "@/components/admin/finances/MonthPicker";
import { formatMoney } from "@/lib/money";
import { monthName, parseYearMonth } from "@/lib/months";
import { expenseTypeLabel } from "@/lib/expense-labels";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "ხარჯები" };

export const dynamic = "force-dynamic";

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await pageAccess("expenses");
  // Months in the shop's time zone (the server runs in UTC): this one and the 23 before.
  const { timeZone } = await getSettings();
  const now = new Date();
  const months = Array.from({ length: 24 }, (_, i) => {
    const r = monthRangeInZone(now, timeZone, -i);
    return { year: r.year, month: r.month };
  });
  const asked = parseYearMonth((await searchParams).month);
  const { month, year } = asked && months.some((m) => m.year === asked.year && m.month === asked.month) ? asked : months[0];

  // The month before, for "was X" under each figure.
  const before = month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
  const [expenses, stats, previous, founderLoan, breakdown, trends] = await Promise.all([
    getExpensesByMonth(month, year),
    getExpenseStats(month, year),
    getExpenseStats(before.month, before.year),
    getFounderLoanBalance(),
    getExpenseBreakdown(month, year),
    getExpenseTrends(6),
  ]);

  if (
    !stats.success ||
    !stats.data ||
    !founderLoan.success ||
    !founderLoan.data ||
    !breakdown.success ||
    !breakdown.data ||
    !trends.success ||
    !trends.data ||
    !expenses.success ||
    !expenses.data
  ) {
    return (
      <Page title="ხარჯები">
        <Banner tone="critical">ხარჯები ვერ ჩაიტვირთა. განაახლეთ გვერდი.</Banner>
      </Page>
    );
  }

  const s = stats.data;
  const was = previous.success && previous.data && previous.data.count > 0 ? previous.data : null;
  const wasIn = monthName(before.year, before.month);
  const loan = founderLoan.data.currentBalance;

  return (
    <Page
      title="ხარჯები"
      actions={<>
        <MonthPicker months={months} selected={{ year, month }} path="/admin/expenses" />
        <ExpenseForm months={months} defaultMonth={{ year, month }} />
      </>}
    >
      <StatGrid>
        <Stat label="ჯამური ხარჯები" value={formatMoney(s.totalAmount)} hint={<>{s.count} ხარჯი{was && <> · {wasIn}: {formatMoney(was.totalAmount)}</>}</>} />
        <Stat
          label="მარკეტინგი"
          value={formatMoney(s.marketingAmount)}
          hint={<>{s.totalAmount > 0 ? ((s.marketingAmount / s.totalAmount) * 100).toFixed(1) : "0.0"}% ჯამიდან{was && <> · {wasIn}: {formatMoney(was.marketingAmount)}</>}</>}
        />
        <Stat
          label="საოპერაციო"
          value={formatMoney(s.operatingAmount)}
          hint={<>ქირა, ხელფასი, პროგრამები{s.taxTracked && s.taxAmount > 0 && ". გადასახადი ცალკეა, როგორც ფინანსებში"}{was && <> · {wasIn}: {formatMoney(was.operatingAmount)}</>}</>}
        />
        <Stat label="დამფუძნებლის ვალი" value={formatMoney(loan)} tone={loan > 0 ? "critical" : "default"} />
      </StatGrid>

      {loan > 0 && (
        <Banner tone="warning" title="დამფუძნებლის მიმართ ვალი" actions={<PayOwnerDialog />}>
          ვალი: <b className="tabular-nums">{formatMoney(loan)}</b>
        </Banner>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>კატეგორიების მიხედვით</CardTitle>
          </CardHeader>
          <CardContent>
            {breakdown.data.length === 0 ? (
              <EmptyState>ამ თვეში ხარჯი ჯერ არ არის.</EmptyState>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {breakdown.data.map((item) => (
                  <li key={item.category} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div>{expenseTypeLabel(item.category)}</div>
                      <div className="text-caption text-zinc-500">{item.count} ხარჯი</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-bold">{formatMoney(item.amount)}</div>
                      <div className="text-caption text-zinc-500">{item.percentage.toFixed(1)}%</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>ბოლო 6 თვე</CardTitle>
          </CardHeader>
          <CardContent>
            <ExpenseChart data={trends.data} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>ხარჯები: {monthName(year, month)}</CardTitle>
        </CardHeader>
        <ExpenseList expenses={expenses.data} />
      </Card>
    </Page>
  );
}
