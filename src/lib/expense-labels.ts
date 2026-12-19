// Georgian names for expense types, shared by the form, the breakdown and the list.
import type { ExpenseType } from "@prisma-client";

export const EXPENSE_TYPE_LABELS: Record<ExpenseType, string> = {
  MARKETING: "მარკეტინგი",
  RENT: "ქირა",
  SOFTWARE: "პროგრამები",
  SALARY: "ხელფასი",
  LOGISTICS: "ლოჯისტიკა",
  TAX: "საგადასახადო",
  OTHER: "სხვა",
};

/** Label for a type key; unknown keys are shown as they are. */
export const expenseTypeLabel = (type: string) => EXPENSE_TYPE_LABELS[type as ExpenseType] ?? type;
