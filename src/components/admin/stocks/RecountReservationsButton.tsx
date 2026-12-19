"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { recountReservationsAction } from "@/actions/admin/stock-actions";

/** Shown when a reserved count can't be right; recounts it from confirmed orders. */
export function RecountReservationsButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    const res = await recountReservationsAction();
    setBusy(false);
    if (!res.success) return setMessage(res.error);
    setMessage(
      res.data.length
        ? res.data.map((c) => `${c.productTitle}: ${c.from}-დან ${c.to}-მდე`).join(" · ")
        : "ყველაფერი სწორია, არაფერი შეცვლილა"
    );
    router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" onClick={run} loading={busy}>
        რეზერვის გადათვლა
      </Button>
      {message && <span className="text-zinc-700">{message}</span>}
    </div>
  );
}
