"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/admin/ui/field";
import { repayFounderLoan } from "@/actions/admin/expenses-actions";

export function PayOwnerDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const value = Number(amount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await repayFounderLoan(value);
    setBusy(false);
    if (!res.success) {
      toast.error(res.error ?? "გადახდა ვერ დაფიქსირდა");
      return;
    }
    setOpen(false);
    setAmount("");
    toast.success("გადახდა დაფიქსირდა");
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">ვალის გადახდა</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[400px]">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>ვალის გადახდა</DialogTitle>
            <DialogDescription>კომპანიის ბანკიდან დამფუძნებლისთვის დაბრუნებული თანხა.</DialogDescription>
          </DialogHeader>
          <Field label="თანხა (₾)">
            <Input
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="text-right tabular-nums"
              autoFocus
              required
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
            <Button type="submit" loading={busy} disabled={!(value > 0)}>დაფიქსირება</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
