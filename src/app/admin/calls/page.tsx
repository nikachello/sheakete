import { formatPhone } from "@/lib/phone";
import Link from "next/link";
import { Phone } from "lucide-react";
import { pageAccess } from "@/lib/admin-auth";
import { getCallQueue } from "@/services/calls/call-queue.service";
import { fillScript, type QueueReason } from "@/lib/call-queue";
import { ageLabel } from "@/lib/today";
import { formatMoney } from "@/lib/money";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { STANDING_LABELS } from "@/lib/customers";
import { getBlocklist } from "@/services/customers/blocklist.service";
import { findBlocked } from "@/lib/blocklist";
import { LeadActions, LeadMarkBadges } from "@/components/admin/leads/table/columns";
import { marksForLeads } from "@/services/orders/order-flags.service";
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

export default async function CallsPage({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  await pageAccess("calls");
  const { lead: selectedId } = await searchParams;
  const { now, settings, queue, head, current, tries, samePhone, standing, customerKey } = await getCallQueue(new Date(), selectedId);
  const blocked = current ? findBlocked(await getBlocklist(), current.customerPhone) : null;
  const when = (d: Date) =>
    d.toLocaleString("ka-GE", { timeZone: settings.timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  // Everyone waiting except the lead on the card.
  const upNext = queue.due.filter((q) => q.lead.id !== current?.id);
  const later = queue.later.filter((q) => q.lead.id !== current?.id);
  // "3× არ უპასუხა" on the waiting list, same rule as the leads table (waiting time is already shown).
  const marks = await marksForLeads([...upNext.slice(0, 20), ...later.slice(0, 20)].map((q) => q.lead), now);
  const missed = (id: string) => marks[id]?.filter((m) => m.kind === "noAnswer");
  const row = "flex min-h-11 items-center justify-between gap-3 border-b border-zinc-100 px-4 py-1.5 last:border-0 hover:bg-zinc-50 focus-visible:bg-zinc-50 focus-visible:outline-none";

  return (
    <Page
      title="ზარები"
      subtitle={<>
        ახლა დასარეკი: <b className="text-zinc-900">{queue.due.length}</b>
        {queue.later.length > 0 && <>, მოგვიანებით: {queue.later.length}</>}.
        {" "}უპასუხო ლიდი რიგში ბრუნდება {settings.noAnswerRetryMinutes} წუთში.
      </>}
      className="mx-0 max-w-[1200px]"
    >
     <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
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
            {blocked && (
              <Banner tone="critical" title="ეს ნომერი შავ სიაშია">
                {blocked.note || "მიზეზი მითითებული არ არის."}{" "}
                {customerKey && <Link href={`/admin/customers/${customerKey}`} className="underline underline-offset-2">მყიდველის გვერდი</Link>}
              </Banner>
            )}
            {samePhone.length > 0 && (
              <Banner
                tone={standing === "risky" ? "critical" : standing === "good" ? "info" : "warning"}
                title={`${standing ? STANDING_LABELS[standing] : "ამ ნომერს სხვა განაცხადებიც აქვს"} (${samePhone.length} სხვა განაცხადი)`}
              >
                <ul>
                  {samePhone.map((o) => (
                    <li key={o.id}>
                      <Link href={`/admin/orders/${o.id}`} className="hover:underline">
                        {when(o.createdAt)} · {o.productTitle ?? "—"} · {STAGE_LABELS[o.status]}
                      </Link>
                    </li>
                  ))}
                </ul>
                {customerKey && <Link href={`/admin/customers/${customerKey}`} className="underline underline-offset-2">მყიდველის გვერდი</Link>}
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
              <LeadActions lead={current} callScreen next="/admin/calls" />
            </div>
            <p className="text-caption text-zinc-500">კლავიშები 1–4 იგივე ღილაკებია. შედეგის შემდეგ ბარათზე რიგის შემდეგი ლიდი გამოჩნდება.</p>
          </CardContent>
        </Card>
      )}
      </div>

      <div className="min-w-0 space-y-5">

      {upNext.length > 0 && (
        <Card>
          <CardHeaderRow title={`რიგში · ${upNext.length}`} />
          <ol className="border-t border-zinc-200">
            {upNext.slice(0, 20).map(({ lead, reason, since }) => (
              <li key={lead.id}>
                <Link href={`/admin/calls?lead=${lead.id}`} className={row} title="ამ ლიდის გახსნა">
                  <span className="min-w-0">
                    <span className="flex items-center gap-1"><span className="truncate">{lead.customerName}</span><LeadMarkBadges marks={missed(lead.id)} /></span>
                    <span className="block truncate text-caption text-zinc-500">{lead.productTitle ?? "—"}</span>
                  </span>
                  <span className="shrink-0 text-right text-caption text-zinc-500">
                    {REASON_LABELS[reason]}<br />{reason === "new" ? `ელოდება ${ageLabel(since, now)}` : when(since)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {later.length > 0 && (
        <Card>
          <CardHeaderRow title={`მოგვიანებით · ${later.length}`} />
          <ul className="border-t border-zinc-200">
            {later.slice(0, 20).map(({ lead, reason, since }) => (
              <li key={lead.id}>
                <Link href={`/admin/calls?lead=${lead.id}`} className={row} title="ახლავე დარეკვა">
                  <span className="flex min-w-0 items-center gap-1"><span className="truncate">{lead.customerName}</span><LeadMarkBadges marks={missed(lead.id)} /></span>
                  <span className="shrink-0 text-caption text-zinc-500">{REASON_LABELS[reason]} · {when(since)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {selectedId && current?.id === selectedId && queue.due[0] && queue.due[0].lead.id !== selectedId && (
        <Button asChild variant="outline" className="w-full"><Link href="/admin/calls">რიგის პირველზე დაბრუნება</Link></Button>
      )}
      </div>
     </div>

      <p className="text-caption text-zinc-500">
        ტექსტი და ხელახლა ცდის დრო იცვლება <Link href="/admin/settings?tab=calls" className="underline underline-offset-2">პარამეტრებში</Link>.
        კომპიუტერზე ზარის ღილაკი ტელეფონს Windows-ის Phone Link-ით გადასცემს.
      </p>
    </Page>
  );
}
