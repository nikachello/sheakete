import { prisma } from "@/lib/prisma";
import { Expense, ExpenseType, Prisma } from "@prisma-client";
import { monthsBetweenInZone } from "@/lib/time";

// Expenses are booked to an accounting month (month 1-12 + year), not to the
// date they were typed in. Every month touched by [start, end] — as calendar
// months in the shop's time zone — is included.

export class ExpenseRepository {
  async findInPeriod(startDate: Date, endDate: Date, timeZone = "UTC"): Promise<Expense[]> {
    const months = monthsBetweenInZone(startDate, endDate, timeZone);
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
    endDate: Date,
    timeZone = "UTC"
  ): Promise<number> {
    const result = await prisma.expense.aggregate({
      where: {
        type,
        isVirtual: {
          not: true,
        },
        OR: monthsBetweenInZone(startDate, endDate, timeZone),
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
