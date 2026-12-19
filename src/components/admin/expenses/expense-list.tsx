"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Expense } from "@prisma-client";
import { deleteExpense } from "@/actions/admin/expenses-actions";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { monthName } from "@/lib/months";
import { expenseTypeLabel } from "@/lib/expense-labels";

function ExpenseRow({ expense }: { expense: Expense }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const automatic = expense.reference?.startsWith("meta-ads:") ?? false;

  const remove = async () => {
    setBusy(true);
    setError(null);
    const res = await deleteExpense(expense.id);
    setBusy(false);
    // On success the page revalidates and the row disappears.
    if (!res.success) {
      setError(res.error ?? "წაშლა ვერ მოხერხდა");
      setConfirming(false);
    }
  };

  return (
    <div
      className={`flex justify-between items-center gap-3 p-2 border rounded ${
        expense.isVirtual ? "text-gray-400 italic bg-gray-50" : "text-black bg-white"
      }`}
    >
      <div className="flex flex-col min-w-0">
        <span className="font-medium">{expense.description}</span>
        <span className="text-xs text-gray-500">
          {monthName(expense.year, expense.month)} · {expenseTypeLabel(expense.type)}
          {" · "}
          {automatic ? "ავტომატური · Meta" : expense.reference || "—"}
          {" · "}
          {expense.paidFromBank ? "კომპანიის ბანკიდან" : "დამფუძნებელმა გადაიხადა"}
        </span>
        {error && <span className="text-xs text-red-600 not-italic">{error}</span>}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {expense.isVirtual && (
          <span className="text-xs px-1 py-0.5 bg-gray-200 rounded">შედის პროდუქტის ფასში</span>
        )}
        <span className="font-bold">{formatMoney(expense.amount)}</span>
        {!automatic &&
          (confirming ? (
            <>
              <Button size="sm" variant="destructive" onClick={remove} disabled={busy}>
                {busy ? "..." : "წაშლა"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                გაუქმება
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="text-zinc-400 hover:text-red-600"
              onClick={() => setConfirming(true)}
              title="წაშლა"
            >
              <Trash2 className="size-4" />
            </Button>
          ))}
      </div>
    </div>
  );
}

export function ExpenseList({ expenses }: { expenses: Expense[] }) {
  return (
    <div className="space-y-2">
      {expenses.map((expense) => <ExpenseRow key={expense.id} expense={expense} />)}
    </div>
  );
}
