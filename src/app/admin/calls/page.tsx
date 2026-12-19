import { formatPhone } from "@/lib/phone";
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
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Page, EmptyState } from "@/components/admin/ui/page";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "ზარები" };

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
    <Page
      title="ზარები"
      subtitle={<>
        ახლა დასარეკი: <b className="text-zinc-900">{queue.due.length}</b>
        {queue.later.length > 0 && <>, მოგვიანებით: {queue.later.length}</>}.
        {" "}უპასუხო ლიდი რიგში ბრუნდება {settings.noAnswerRetryMinutes} წუთში.
      </>}
      className="mx-0 max-w-[760px]"
    >
      {!current || !head ? (
        <Card>
          <CardContent className="pt-4">
            <EmptyState>
              ახლა დასარეკი არავინაა.
              {queue.later[0] && <> შემდეგი: {queue.later[0].lead.customerName}, {when(queue.later[0].since)}.</>}
            </EmptyState>
            <div className="mt-2 rounded-lg bg-zinc-50 px-3 py-2.5">
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-caption text-zinc-500">ზარის ტექსტი</p>
                <Link href="/admin/settings?tab=calls" className="text-caption text-zinc-500 underline underline-offset-2 hover:text-zinc-900">შეცვლა</Link>
              </div>
              <p className="whitespace-pre-line text-zinc-700">{settings.callScript || "ტექსტი არ არის დაწერილი."}</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-2 px-4 pt-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{REASON_LABELS[head.reason]}</Badge>
                <span className="text-caption text-zinc-500">
                  {head.reason === "new" && <>ელოდება {ageLabel(current.createdAt, now)}</>}
                  {head.reason === "callback" && <>დათქმული: {when(head.since)}</>}
                  {tries > 0 && <>{head.reason !== "retry" ? " · " : ""}{tries} უპასუხო ზარი</>}
                </span>
              </div>
              <h2 className="text-stat font-bold">{current.customerName}</h2>
            </div>
            <div className="flex items-center gap-0.5">
              <OrderEditButton order={current} />
              <OrderHistoryButton orderId={current.id} title={current.customerName} />
            </div>
          </div>
          <CardContent className="space-y-4 pt-3">
            <Button asChild size="lg" className="w-full sm:w-auto">
              <a href={`tel:${current.customerPhone}`}>
                <Phone /> {formatPhone(current.customerPhone)}
              </a>
            </Button>
            <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5">
              <dt className="text-zinc-500">პროდუქტი</dt>
              <dd>{[current.productTitle, current.comboDetails].filter(Boolean).join(" · ") || <span className="text-zinc-400">—</span>}</dd>
              <dt className="text-zinc-500">რაოდენობა</dt>
              <dd className="tabular-nums">{current.quantity}</dd>
              <dt className="text-zinc-500">ფასი</dt>
              <dd className="font-bold tabular-nums">{current.expectedPrice ? formatMoney(current.expectedPrice) : <span className="font-normal text-zinc-400">—</span>}</dd>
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
              <Banner tone="warning" title={`ამ ნომერს სხვა განაცხადებიც აქვს (${samePhone.length})`}>
                <ul>
                  {samePhone.map((o) => (
                    <li key={o.id}>
                      {when(o.createdAt)} · {o.productTitle ?? "—"} · {STAGE_LABELS[o.status]}
                    </li>
                  ))}
                </ul>
              </Banner>
            )}
            {settings.callScript && (
              <div className="rounded-lg bg-zinc-50 px-3 py-2.5">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-caption text-zinc-500">რა ვუთხრა</p>
                  <Link href="/admin/settings?tab=calls" className="text-caption text-zinc-500 underline underline-offset-2 hover:text-zinc-900">ტექსტის შეცვლა</Link>
                </div>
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
            <div className="border-t border-zinc-200 pt-3 [&>div]:flex-wrap">
              <LeadActions lead={current} />
            </div>
          </CardContent>
        </Card>
      )}

      {queue.due.length > 1 && (
        <Card>
          <CardHeaderRow title={`შემდეგები რიგში · ${queue.due.length - 1}`} />
          <ol className="border-t border-zinc-200">
            {queue.due.slice(1, 21).map(({ lead, reason, since }) => (
              <li key={lead.id} className="flex h-9 items-center justify-between gap-3 border-b border-zinc-100 px-4 last:border-0">
                <span className="truncate">{lead.customerName} <span className="text-zinc-500">· {lead.productTitle ?? "—"}</span></span>
                <span className="shrink-0 text-caption text-zinc-500">
                  {REASON_LABELS[reason]} · {reason === "new" ? `ელოდება ${ageLabel(since, now)}` : when(since)}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {queue.later.length > 0 && (
        <Card>
          <CardHeaderRow title={`მოგვიანებით · ${queue.later.length}`} />
          <ul className="border-t border-zinc-200">
            {queue.later.slice(0, 20).map(({ lead, reason, since }) => (
              <li key={lead.id} className="flex h-9 items-center justify-between gap-3 border-b border-zinc-100 px-4 last:border-0">
                <span className="truncate">{lead.customerName}</span>
                <span className="shrink-0 text-caption text-zinc-500">{REASON_LABELS[reason]} · {when(since)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-caption text-zinc-500">
        ტექსტი და ხელახლა ცდის დრო იცვლება <Link href="/admin/settings?tab=calls" className="underline underline-offset-2">პარამეტრებში</Link>.
        კომპიუტერზე ზარის ღილაკი ტელეფონს Windows-ის Phone Link-ით გადასცემს.
      </p>
    </Page>
  );
}
