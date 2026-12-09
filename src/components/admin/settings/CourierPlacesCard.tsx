"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { syncCourierPlaces } from "@/actions/admin/settings-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function CourierPlacesCard({ active, lastSyncedAt, url }: { active: number; lastSyncedAt: string | null; url: string }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const sync = async () => {
    setBusy(true);
    setStatus(null);
    const res = await syncCourierPlaces();
    setBusy(false);
    setStatus(
      res.success
        ? { ok: true, text: `განახლდა: ${res.data?.active ?? 0} აქტიური ადგილი` }
        : { ok: false, text: res.error },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>კურიერის ქალაქები და სოფლები</CardTitle>
        <p className="text-sm text-muted-foreground">
          შეკვეთაში ადგილის არჩევისას ზონა, ექსპრესის ხელმისაწვდომობა და ფასი ავტომატურად განისაზღვრება.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">
          {active > 0 ? (
            <>
              <b>{active}</b> აქტიური ადგილი
              {lastSyncedAt && <> · ბოლო განახლება {new Date(lastSyncedAt).toLocaleString("ka-GE")}</>}
            </>
          ) : (
            <span className="text-amber-700">სია ჯერ არ არის ჩამოტვირთული — დააჭირეთ განახლებას.</span>
          )}
        </p>
        <div className="flex items-center gap-3">
          <Button onClick={sync} disabled={busy} variant={active ? "outline" : "default"}>
            <RefreshCw className={`size-4 mr-1 ${busy ? "animate-spin" : ""}`} />
            {busy ? "მიმდინარეობს..." : "კურიერისგან განახლება"}
          </Button>
          {status && <span className={`text-sm ${status.ok ? "text-green-700" : "text-red-600"}`}>{status.text}</span>}
        </div>
        <p className="text-xs text-muted-foreground break-all">წყარო: {url}</p>
      </CardContent>
    </Card>
  );
}
