import Link from "next/link";
import { Phone } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { getCallQueue } from "@/services/calls/call-queue.service";
import { fillScript, type QueueReason } from "@/lib/call-queue";
import { ageLabel } from "@/lib/today";
import { formatMoney } from "@/lib/money";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { LeadActions } from "@/components/admin/leads/table/columns";
import { OrderHistoryButton } from "@/components/admin/orders/OrderHistoryDialog";
import { OrderEditButton } from "@/components/admin/orders/OrderEditDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const REASON_LABELS: Record<QueueReason, string> = {
  callback: "გადარეკვა",
  new: "ახალი ლიდი",
  retry: "ისევ ცდა",
};

export default async function CallsPage() {
  await requireAdmin();
  const { now, settings, queue, current, tries, samePhone } = await getCallQueue();
  const when = (d: Date) =>
    d.toLocaleString("ka-GE", { timeZone: settings.timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const head = queue.due[0];

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <div>
        <h1 className="text-3xl font-bold">ზარები</h1>
        <p className="text-sm text-zinc-500">
          ახლა დასარეკი: <b>{queue.due.length}</b>
          {queue.later.length > 0 && <> · მოგვიანებით: {queue.later.length}</>}
          {" · "}უპასუხო ლიდი რიგში ბრუნდება {settings.noAnswerRetryMinutes} წუთში
        </p>
      </div>

      {!current || !head ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-lg font-medium text-green-700">✓ ახლა დასარეკი არავინაა</p>
            {queue.later[0] && (
              <p className="mt-2 text-sm text-zinc-600">
                შემდეგი: {queue.later[0].lead.customerName}, {when(queue.later[0].since)}
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-zinc-900">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium">
                {REASON_LABELS[head.reason]}
                {head.reason === "new" && <> · ელოდება {ageLabel(current.createdAt, now)}</>}
                {head.reason === "callback" && <> · დათქმული: {when(head.since)}</>}
                {tries > 0 && <> · {tries} უპასუხო ზარი</>}
              </span>
              <span className="flex items-center gap-1">
                <OrderEditButton order={current} />
                <OrderHistoryButton orderId={current.id} title={current.customerName} />
              </span>
            </div>
            <CardTitle className="text-2xl">{current.customerName}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <a
              href={`tel:${current.customerPhone}`}
              className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-4 text-xl font-semibold text-white hover:bg-green-700"
            >
              <Phone className="size-6" /> {current.customerPhone}
            </a>

            <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
              <dt className="text-zinc-500">პროდუქტი</dt>
              <dd>{[current.productTitle, current.comboDetails].filter(Boolean).join(" · ") || "—"}</dd>
              <dt className="text-zinc-500">რაოდენობა</dt>
              <dd>{current.quantity}</dd>
              <dt className="text-zinc-500">ფასი</dt>
              <dd className="font-semibold">{current.expectedPrice ? formatMoney(current.expectedPrice) : "—"}</dd>
              <dt className="text-zinc-500">მისამართი</dt>
              <dd>{[current.city, current.address].filter(Boolean).join(", ") || <span className="text-amber-700">დასაზუსტებელია</span>}</dd>
              {current.notes && (
                <>
                  <dt className="text-zinc-500">შენიშვნა</dt>
                  <dd className="whitespace-pre-line">{current.notes}</dd>
                </>
              )}
            </dl>

            {samePhone.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                <p className="font-medium">ამ ნომერს სხვა განაცხადებიც აქვს ({samePhone.length}):</p>
                <ul className="mt-1 text-zinc-700">
                  {samePhone.map((o) => (
                    <li key={o.id}>
                      {when(o.createdAt)} · {o.productTitle ?? "—"} · {STAGE_LABELS[o.status]}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {settings.callScript && (
              <div className="rounded-lg bg-zinc-50 p-3 text-sm">
                <p className="mb-1 text-xs font-semibold text-zinc-500">რა ვუთხრა</p>
                <p className="whitespace-pre-line">
                  {fillScript(settings.callScript, {
                    name: current.customerName,
                    product: current.productTitle,
                    price: current.expectedPrice ? formatMoney(current.expectedPrice) : null,
                    city: current.city,
                  })}
                </p>
              </div>
            )}

            <div className="[&_button]:h-11 [&_button]:px-4 [&>div]:flex-wrap">
              <LeadActions lead={current} />
            </div>
          </CardContent>
        </Card>
      )}

      {queue.due.length > 1 && (
        <Card>
          <CardHeader><CardTitle>შემდეგები რიგში</CardTitle></CardHeader>
          <CardContent>
            <ol className="divide-y text-sm">
              {queue.due.slice(1, 21).map(({ lead, reason, since }) => (
                <li key={lead.id} className="flex justify-between gap-3 py-2">
                  <span className="truncate">{lead.customerName} · {lead.productTitle ?? "—"}</span>
                  <span className="shrink-0 text-zinc-500">
                    {REASON_LABELS[reason]} · {reason === "new" ? `ელოდება ${ageLabel(since, now)}` : when(since)}
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      {queue.later.length > 0 && (
        <Card>
          <CardHeader><CardTitle>მოგვიანებით</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {queue.later.slice(0, 20).map(({ lead, reason, since }) => (
                <li key={lead.id} className="flex justify-between gap-3 py-2">
                  <span className="truncate">{lead.customerName}</span>
                  <span className="shrink-0 text-zinc-500">{REASON_LABELS[reason]} · {when(since)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-zinc-400">
        ტექსტი და ხელახლა ცდის დრო იცვლება <Link href="/admin/settings" className="underline">პარამეტრებში</Link>.
        კომპიუტერზე ზარის ღილაკი ტელეფონს Windows-ის Phone Link-ით გადასცემს.
      </p>
    </div>
  );
}
