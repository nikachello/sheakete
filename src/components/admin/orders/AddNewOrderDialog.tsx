"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { OrderFormDialog } from "./OrderFormDialog";

export function AddOrderDialog() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        ახალი შეკვეთა
      </Button>

      <OrderFormDialog open={open} onOpenChange={setOpen} mode="create" />
    </>
  );
}
