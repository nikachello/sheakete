import { prisma } from "@/lib/prisma";
import { Expense, ExpenseType, Prisma } from "@prisma-client";

// Expenses are booked to an accounting month (month 1-12 + year), not to the
// date they were typed in. Every month touched by [start, end] is included.
function monthsInRange(startDate: Date, endDate: Date) {
  const months: { month: number; year: number }[] = [];
  const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
  while (cursor <= endDate) {
    months.push({ month: cursor.getMonth() + 1, year: cursor.getFullYear() });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

export class ExpenseRepository {
  async findInPeriod(startDate: Date, endDate: Date): Promise<Expense[]> {
    const months = monthsInRange(startDate, endDate);
    if (!months.length) return [];
    return prisma.expense.findMany({
      where: {
        OR: months,
        isVirtual: {
          not: true,
        },
      },
    });
  }

  async findByMonth(month: number, year: number): Promise<Expense[]> {
    return prisma.expense.findMany({
      where: {
        month,
        year,
        isVirtual: {
          not: true,
        },
      },

      include: {
        founderLoan: true,
        bankTransaction: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async getTotalByType(
    type: ExpenseType,
    startDate: Date,
    endDate: Date
  ): Promise<number> {
    const result = await prisma.expense.aggregate({
      where: {
        type,
        isVirtual: {
          not: true,
        },
        OR: monthsInRange(startDate, endDate),
      },
      _sum: {
        amount: true,
      },
    });

    return result._sum.amount || 0;
  }

  async create(
    data: Prisma.ExpenseCreateInput,
    tx?: Prisma.TransactionClient
  ): Promise<Expense> {
    const client = tx || prisma;
    return client.expense.create({ data });
  }
}
