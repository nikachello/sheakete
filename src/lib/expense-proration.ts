// Expenses are booked to a calendar month. A report over part of a month
// takes the matching share: 10 days of a 30-day month carry a third of the rent.

export interface MonthlyAmount {
  amount: number;
  /** [start, end) of the month the amount is booked to. */
  monthStart: Date;
  monthEnd: Date;
}

/** The share of a monthly amount that falls inside [start, end). */
export function proratedAmount(e: MonthlyAmount, start: Date, end: Date): number {
  const month = e.monthEnd.getTime() - e.monthStart.getTime();
  if (month <= 0) return 0;
  const overlap = Math.min(end.getTime(), e.monthEnd.getTime()) - Math.max(start.getTime(), e.monthStart.getTime());
  return overlap <= 0 ? 0 : e.amount * Math.min(1, overlap / month);
}
