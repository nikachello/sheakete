"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { blockCustomer, unblockCustomer } from "@/actions/admin/customers-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/admin/ui/field";
import { Input } from "@/components/ui/input";

/** Adds a number to the blacklist (asking why), or takes it off. */
export function BlockButton({ phone, name, blocked }: { phone: string; name: string; blocked: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<{ success: boolean; error?: string }>, done: string) => {
    setBusy(true);
    try {
      const res = await action();
      if (!res.success) return void toast.error(res.error ?? "შეცდომა");
      toast.success(`${name}: ${done}`);
      setOpen(false);
      setNote("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  if (blocked) {
    return (
      <Button variant="outline" loading={busy} onClick={() => run(() => unblockCustomer(phone), "ამოღებულია შავი სიიდან")}>
        შავი სიიდან ამოღება
      </Button>
    );
  }
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>შავ სიაში დამატება</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <form onSubmit={(e) => { e.preventDefault(); run(() => blockCustomer(phone, note), "დაემატა შავ სიას"); }} className="space-y-4">
            <DialogHeader>
              <DialogTitle>შავ სიაში დამატება: {name}</DialogTitle>
              <DialogDescription>
                ამ ნომრის განაცხადები კვლავ შემოვა, მაგრამ ლიდებში, ზარების ეკრანზე და შეკვეთაზე წითლად მოინიშნება.
              </DialogDescription>
            </DialogHeader>
            <Field label="მიზეზი (არასავალდებულო)">
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="მაგ. ორჯერ არ აიღო ამანათი" autoFocus />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>გაუქმება</Button>
              <Button type="submit" loading={busy}>შავ სიაში დამატება</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
