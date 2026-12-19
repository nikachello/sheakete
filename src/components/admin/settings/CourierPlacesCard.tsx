"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { syncCourierPlaces } from "@/actions/admin/settings-actions";
import { toast } from "sonner";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format-date";

export function CourierPlacesCard({ active, lastSyncedAt, url }: { active: number; lastSyncedAt: string | null; url: string }) {
  const [busy, setBusy] = useState(false);

  const sync = async () => {
    setBusy(true);
    const res = await syncCourierPlaces();
    setBusy(false);
    if (res.success) toast.success(`განახლდა: ${res.data?.active ?? 0} აქტიური ადგილი`);
    else toast.error(res.error);
  };

  return (
    <Card>
      <CardHeaderRow
        title="კურიერის ქალაქები და სოფლები"
        description="შეკვეთაში ადგილის არჩევისას ზონა, ექსპრესის ხელმისაწვდომობა და ფასი ავტომატურად განისაზღვრება."
        actions={
          <Button onClick={sync} loading={busy} variant={active ? "outline" : "default"} size="sm">
            {!busy && <RefreshCw />}
            კურიერისგან განახლება
          </Button>
        }
      />
      <CardContent className="space-y-2">
        {active > 0 ? (
          <p>
            <span className="font-bold tabular-nums">{active}</span> აქტიური ადგილი
            {lastSyncedAt && <span className="text-zinc-500">, ბოლო განახლება {formatDateTime(lastSyncedAt)}</span>}
          </p>
        ) : (
          <Banner tone="warning">სია ჯერ არ არის ჩამოტვირთული. დააჭირეთ განახლებას.</Banner>
        )}
        <p className="break-all text-caption text-zinc-500">წყარო: {url}</p>
      </CardContent>
    </Card>
  );
}
