"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Expense } from "@prisma-client";
import { deleteExpense } from "@/actions/admin/expenses-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBox, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useConfirm } from "@/components/admin/ui/confirm";
import { formatMoney } from "@/lib/money";
import { expenseTypeLabel } from "@/lib/expense-labels";
import { cn } from "@/lib/utils";

function ExpenseRow({ expense }: { expense: Expense }) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const automatic = expense.reference?.startsWith("meta-ads:") ?? false;

  const remove = async () => {
    const ok = await confirm({
      title: "ხარჯის წაშლა",
      description: `${expense.description}, ${formatMoney(expense.amount)}`,
      confirmLabel: "წაშლა",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    const res = await deleteExpense(expense.id);
    setBusy(false);
    // On success the page revalidates and the row disappears.
    if (!res.success) toast.error(res.error ?? "წაშლა ვერ მოხერხდა");
  };

  return (
    <TableRow className={cn(expense.isVirtual && "[&>td]:text-zinc-500")}>
      <TableCell stickyLeft className="max-w-[320px] truncate">{expense.description}</TableCell>
      <TableCell>{expenseTypeLabel(expense.type)}</TableCell>
      <TableCell className="text-zinc-600">
        {automatic ? "ავტომატური, Meta" : expense.reference || "—"}
      </TableCell>
      <TableCell className="text-zinc-600">
        {expense.paidFromBank ? "კომპანიის ბანკიდან" : "დამფუძნებელმა"}
      </TableCell>
      <TableCell>
        {expense.isVirtual && <Badge tone="neutral">შედის პროდუქტის ფასში</Badge>}
      </TableCell>
      <TableCell numeric className="font-bold">{formatMoney(expense.amount)}</TableCell>
      <TableCell className="w-10 px-1">
        {!automatic && (
          <Button size="icon-sm" variant="destructive-ghost" onClick={remove} loading={busy} title="წაშლა" aria-label="წაშლა">
            {!busy && <Trash2 className="size-4" />}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

export function ExpenseList({ expenses }: { expenses: Expense[] }) {
  return (
    <TableBox className="max-h-[calc(100dvh-8rem)] border-t border-zinc-200">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead stickyLeft>აღწერა</TableHead>
            <TableHead>ტიპი</TableHead>
            <TableHead>წყარო</TableHead>
            <TableHead>ვინ გადაიხადა</TableHead>
            <TableHead />
            <TableHead numeric>თანხა</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {expenses.length === 0
            ? <TableEmpty colSpan={7}>ამ თვეში ხარჯი ჯერ არ არის.</TableEmpty>
            : expenses.map((expense) => <ExpenseRow key={expense.id} expense={expense} />)}
        </TableBody>
      </Table>
    </TableBox>
  );
}
