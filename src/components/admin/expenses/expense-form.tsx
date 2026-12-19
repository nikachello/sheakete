"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/admin/ui/field";
import { Segmented } from "@/components/admin/ui/segmented";
import { ExpenseType } from "@prisma-client";
import { createExpense } from "@/actions/admin/expenses-actions";
import { monthKey, monthName, parseYearMonth } from "@/lib/months";

type Payer = "company" | "founder";

type ExpenseFormState = {
  type: ExpenseType;
  amount: string;
  description: string;
  reference: string;
  payer: Payer;
};

const EMPTY: ExpenseFormState = { type: ExpenseType.OTHER, amount: "", description: "", reference: "", payer: "company" };

type YM = { year: number; month: number };

export function ExpenseForm({ months, defaultMonth }: { months: YM[]; defaultMonth: YM }) {
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(monthKey(defaultMonth));
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<ExpenseFormState>(EMPTY);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const ym = parseYearMonth(period) ?? defaultMonth;
    const result = await createExpense({
      type: formData.type,
      amount: parseFloat(formData.amount),
      description: formData.description || undefined,
      reference: formData.reference || undefined,
      month: ym.month,
      year: ym.year,
      isVirtual: false,
      payer: formData.payer,
    });

    setLoading(false);

    if (result.success) {
      setOpen(false);
      setFormData(EMPTY);
      toast.success("ხარჯი დაემატა");
    } else {
      toast.error(result.error ?? "ხარჯი ვერ დაემატა");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setPeriod(monthKey(defaultMonth)); }}>
      <DialogTrigger asChild>
        <Button><Plus />ხარჯის დამატება</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[440px]">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>ახალი ხარჯი</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <Field label="კატეგორია">
              <NativeSelect
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as ExpenseType })}
                required
              >
                <option value={ExpenseType.MARKETING}>მარკეტინგი</option>
                <option value={ExpenseType.RENT}>ქირა</option>
                <option value={ExpenseType.SOFTWARE}>პროგრამები</option>
                <option value={ExpenseType.SALARY}>ხელფასი</option>
                <option value={ExpenseType.LOGISTICS}>ლოჯისტიკა</option>
                <option value={ExpenseType.TAX}>საგადასახადო</option>
                <option value={ExpenseType.OTHER}>სხვა</option>
              </NativeSelect>
            </Field>

            <Field label="რომელი თვის ხარჯია">
              <NativeSelect value={period} onChange={(e) => setPeriod(e.target.value)}>
                {months.map((m) => <option key={monthKey(m)} value={monthKey(m)}>{monthName(m.year, m.month)}</option>)}
              </NativeSelect>
            </Field>

            <Field label="თანხა (₾)">
              <Input
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                className="text-right tabular-nums"
                required
              />
            </Field>

            <Field label="აღწერა">
              <Input
                type="text"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="მაგ. Facebook-ის რეკლამა, დეკემბერი"
              />
            </Field>

            <Field label="ვინ გადაიხადა">
              <Segmented<Payer>
                options={[
                  { value: "company", label: "კომპანიამ" },
                  { value: "founder", label: "დამფუძნებელმა" },
                ]}
                value={formData.payer}
                onChange={(v) => setFormData({ ...formData, payer: v })}
              />
            </Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={loading}>
              გაუქმება
            </Button>
            <Button type="submit" loading={loading}>დამატება</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
