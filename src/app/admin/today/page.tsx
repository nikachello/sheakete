import { formatPhone } from "@/lib/phone";
import Link from "next/link";
import type { Order } from "@prisma-client";
import { pageAccess } from "@/lib/admin-auth";
import { getToday } from "@/services/today/today.service";
import { getSettings } from "@/services/settings/settings.service";
import { ageLabel, leadWaitingTooLong } from "@/lib/today";
import { courierDebtLabel } from "@/lib/courier-account";
import { LeadActions } from "@/components/admin/leads/table/columns";
import { OrderStageCell } from "@/components/admin/orders/table/OrderStageCell";
import { OrderHistoryButton } from "@/components/admin/orders/OrderHistoryDialog";
import { OrderEditButton } from "@/components/admin/orders/OrderEditDialog";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Page, EmptyState, SectionLabel } from "@/components/admin/ui/page";
import { Stat, StatGrid } from "@/components/admin/ui/stat";
import { formatMoney } from "@/lib/money";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "დღეს" };

export const dynamic = "force-dynamic";

const money = formatMoney;

/** One "today vs an average day" figure; red when today is well below (or, for refusals, above) normal. */
function Pulse({ label, today, avg, inverse = false }: { label: string; today: number; avg: number; inverse?: boolean }) {
  const off = avg >= 1 && (inverse ? today > avg * 1.5 : today < avg * 0.5);
  return (
    <div className="bg-white px-4 py-2.5">
      <div className="text-caption text-zinc-500">{label}</div>
      <div className="mt-0.5 tabular-nums">
        <b className={off ? "text-red-700" : undefined}>{today}</b>{" "}
        <span className="text-caption text-zinc-500">საშ. {avg}</span>
      </div>
    </div>
  );
}

function Late({ children }: { children: React.ReactNode }) {
  return <span className="text-red-700">{children}</span>;
}

/** One person/order row: who, what, how long, and the actions. */
function Row({ order, meta, actions }: { order: Order; meta: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b border-zinc-100 py-2.5 last:border-0 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-bold">{order.customerName}</span>
          <a href={`tel:${order.customerPhone}`} className="text-zinc-600 hover:text-zinc-900 hover:underline">
            {formatPhone(order.customerPhone)}
          </a>
        </div>
        <div className="truncate text-caption text-zinc-500">
          {[order.productTitle, order.comboDetails, order.expectedPrice ? money(order.expectedPrice) : null, order.city]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <div className="text-caption text-zinc-600">{meta}</div>
      </div>
      <div className="flex flex-wrap items-center gap-1 md:shrink-0 md:flex-nowrap">
        {actions}
        <OrderEditButton order={order} />
        <OrderHistoryButton orderId={order.id} title={order.customerName} />
      </div>
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="border-t border-zinc-200 px-4 py-3 first:border-t-0">
      <SectionLabel>{title} · {count}</SectionLabel>
      <div>{children}</div>
    </section>
  );
}

export default async function TodayPage() {
  await pageAccess("today");
  const [data, { timeZone }] = await Promise.all([getToday(), getSettings()]);
  const { now, thresholds: t, calls, ship, transit, money: owes, pulse, stock, activity } = data;

  const when = (d: Date) =>
    d.toLocaleString("ka-GE", { timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const callCount = calls.due.length + calls.newLeads.length + calls.noAnswer.length;
  const lateShip = ship.orders.filter((o) => o.late).length;
  const lateTransit = transit.filter((o) => o.late).length;

  return (
    <Page
      title="დღეს"
      subtitle={now.toLocaleDateString("ka-GE", { timeZone, weekday: "long", day: "numeric", month: "long" })}
    >
      {/* What needs doing, at a glance */}
      <StatGrid>
        <Stat href="#calls" label="დასარეკი" value={callCount}
          hint={calls.due.length ? `${calls.due.length} გადარეკვა დროშია` : "ახლა არავინ"}
          tone={calls.due.length ? "warning" : "default"} />
        <Stat href="#ship" label="გასაგზავნი" value={ship.orders.length}
          hint={lateShip ? `${lateShip} აგვიანებს (${t.shipWithinHours} სთ-ზე მეტი)` : `ზღვარი ${t.shipWithinHours} სთ`}
          tone={lateShip ? "warning" : "default"} />
        <Stat href="#transit" label="კურიერთან" value={transit.length}
          hint={lateTransit ? `${lateTransit} გზაშია ${t.transitAlertDays} დღეზე მეტი` : `ზღვარი ${t.transitAlertDays} დღე`}
          tone={lateTransit ? "warning" : "default"} />
        <Stat href="#money" label={courierDebtLabel(owes.amount)} value={money(Math.abs(owes.amount))}
          hint={owes.overdueCount ? `${money(owes.overdueAmount)} ${t.remittanceAlertDays} დღეზე მეტია` : `${owes.count} შეკვეთა`}
          tone={owes.overdueCount ? "warning" : "default"} />
      </StatGrid>

      {/* Business stopped? The loudest thing on the screen. */}
      {activity.quiet && (
        <Banner tone="critical" title={activity.lastLeadAt
          ? `ბოლო ${ageLabel(activity.lastLeadAt, now)} ახალი ლიდი არ შემოსულა`
          : "ლიდი ჯერ არ შემოსულა"}>
          {activity.lastLeadAt && <>ბოლო ლიდი: {when(activity.lastLeadAt)}. </>}
          {activity.lastConfirmedAt && <>ბოლო დადასტურება: {when(activity.lastConfirmedAt)}. </>}
          შეამოწმეთ რეკლამა და საიტის ფორმა.
        </Banner>
      )}

      {/* Today so far, against an average day of the last week */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200 sm:grid-cols-4 lg:grid-cols-7 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
          <Pulse label="ახალი ლიდი" today={pulse.leadsToday} avg={pulse.week.leads} />
          <Pulse label="დადასტურდა" today={pulse.confirmed} avg={pulse.week.confirmed} />
          <Pulse label="გაიგზავნა" today={pulse.shipped} avg={pulse.week.shipped} />
          <Pulse label="მიტანილი შეკვეთა" today={pulse.delivered} avg={pulse.week.delivered} />
          <Pulse label="გაყიდული ერთეული" today={pulse.unitsSold} avg={pulse.week.unitsSold} />
          <Pulse label="უარი" today={pulse.refused} avg={pulse.week.refused} inverse />
          <div className="bg-white px-4 py-2.5">
            <div className="text-caption text-zinc-500">დადასტურება, 30 დღე</div>
            <Link href="/admin/leads" className="mt-0.5 block font-bold tabular-nums hover:underline">
              {activity.confirmationRate == null ? "—" : `${activity.confirmationRate.toFixed(0)}%`}
            </Link>
          </div>
        </div>
        <p className="text-caption text-zinc-500">
          „საშ.“ არის საშუალო დღეში ბოლო 7 დღეში. გუშინ: {pulse.leadsYesterday} ლიდი.
          30 დღეში {activity.confirmed30} დადასტურდა, {activity.cancelled30} გაუქმდა.
        </p>
      </div>

      {/* 1. Calls */}
      <Card id="calls" className="scroll-mt-4">
        <CardHeaderRow
          title="დასარეკი"
          actions={callCount > 0 && <Button asChild size="sm"><Link href="/admin/calls">ზარების დაწყება</Link></Button>}
        />
        <div className="border-t border-zinc-200">
          <Section title="გადარეკვა დღეს" count={calls.due.length}>
            {calls.due.length === 0 ? <EmptyState>დღეს გადასარეკი არ არის.{calls.later ? ` მომავალში: ${calls.later}.` : ""}</EmptyState> :
              calls.due.map((o) => {
                const overdue = o.followUpAt != null && o.followUpAt < now;
                return (
                  <Row key={o.id} order={o}
                    meta={o.followUpAt
                      ? overdue ? <Late>დრო გავიდა: {when(o.followUpAt)}</Late> : when(o.followUpAt)
                      : <Late>დრო მითითებული არ არის</Late>}
                    actions={<LeadActions lead={o} />} />
                );
              })}
          </Section>
          <Section title="ახალი ლიდები" count={calls.newLeads.length}>
            {calls.newLeads.length === 0 ? <EmptyState>ყველა ახალ ლიდს დაურეკეთ.</EmptyState> :
              calls.newLeads.map((o) => (
                <Row key={o.id} order={o}
                  meta={leadWaitingTooLong(o.createdAt, t, now)
                    ? <Late>ელოდება {ageLabel(o.createdAt, now)}</Late>
                    : <>ელოდება {ageLabel(o.createdAt, now)}</>}
                  actions={<LeadActions lead={o} />} />
              ))}
          </Section>
          <Section title="არ უპასუხეს, სცადეთ ისევ" count={calls.noAnswer.length}>
            {calls.noAnswer.length === 0 ? <EmptyState>სია ცარიელია.</EmptyState> :
              calls.noAnswer.map((o) => (
                <Row key={o.id} order={o}
                  meta={<>{o.tries}-ე მცდელობა, ბოლო {ageLabel(o.updatedAt, now)} წინ</>}
                  actions={<LeadActions lead={o} />} />
              ))}
          </Section>
        </div>
      </Card>

      {/* 2. Pack & ship */}
      <Card id="ship" className="scroll-mt-4">
        <CardHeaderRow title={`შესაფუთი და გასაგზავნი · ${ship.orders.length}`} />
        <CardContent className="pb-2">
          {ship.packing.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {ship.packing.map((p) => (
                <Badge key={p.title}>{p.title}: <b>{p.units}</b></Badge>
              ))}
            </div>
          )}
          {ship.orders.length === 0 ? <EmptyState>გასაგზავნი არაფერია.</EmptyState> :
            ship.orders.map((o) => (
              <Row key={o.id} order={o}
                meta={o.late
                  ? <Late>დადასტურდა {ageLabel(o.since, now)} წინ, აგვიანებს</Late>
                  : <>დადასტურდა {ageLabel(o.since, now)} წინ{o.address ? ` · ${o.address}` : ""}</>}
                actions={<OrderStageCell order={o} />} />
            ))}
        </CardContent>
      </Card>

      {/* 3. With the courier */}
      <Card id="transit" className="scroll-mt-4">
        <CardHeaderRow title={`კურიერთან · ${transit.length}`} />
        <CardContent className="pb-2">
          {transit.length === 0 ? <EmptyState>გზაში ამანათი არ არის.</EmptyState> :
            transit.map((o) => (
              <Row key={o.id} order={o}
                meta={o.late
                  ? <Late>გზაშია {ageLabel(o.since, now)}, გადაამოწმეთ კურიერთან</Late>
                  : <>გზაშია {ageLabel(o.since, now)}</>}
                actions={<OrderStageCell order={o} />} />
            ))}
        </CardContent>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        {/* 4. Money the courier holds */}
        <Card id="money" className="scroll-mt-4">
          <CardHeaderRow title={owes.amount < 0 ? "კურიერთან ანგარიში" : "კურიერისგან მისაღები"}
            actions={<Button asChild size="sm" variant="outline"><Link href="/admin/remittances">ჩარიცხვის დამატება</Link></Button>} />
          <CardContent className="space-y-1">
            {owes.count === 0 && Math.abs(owes.amount) < 0.005 ? <EmptyState>კურიერთან ანგარიში სწორია.</EmptyState> : (
              <>
                <p className="text-stat font-bold tabular-nums">{money(Math.abs(owes.amount))}</p>
                <p className="text-zinc-600">
                  {courierDebtLabel(owes.amount)}{owes.amount < 0 ? " (მაგ. მისი საფასური ან ინვოისი)." : ": ეს თანხა უნდა ჩაგვირიცხოს."}
                </p>
                <p className="text-zinc-600">
                  {owes.count} შეკვეთა ჯერ არ ჩარიცხულა. ბალანსი კურიერის გვერდის მიხედვით.
                  {owes.oldestDeliveredAt && ` უძველესი: ${ageLabel(owes.oldestDeliveredAt, now)} წინ.`}
                </p>
                {owes.overdueCount > 0 && (
                  <p className="text-red-700">
                    {money(owes.overdueAmount)} ({owes.overdueCount}) {t.remittanceAlertDays} დღეზე მეტია. მოითხოვეთ ჩარიცხვა.
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* 5. Stock */}
        <Card>
          <CardHeaderRow title="მარაგი"
            actions={<Button asChild size="sm" variant="outline"><Link href="/admin/stocks">მარაგები</Link></Button>} />
          <CardContent>
            {stock.length === 0 ? <EmptyState>მარაგი საკმარისია.</EmptyState> : (
              <table className="w-full tabular-nums">
                <thead>
                  <tr className="text-caption text-zinc-500">
                    <th className="pb-1 text-left font-normal">პროდუქტი</th>
                    <th className="pb-1 text-right font-normal">ხელმისაწვდომი</th>
                    <th className="pb-1 text-right font-normal">დარჩა</th>
                  </tr>
                </thead>
                <tbody>
                  {stock.map((a) => (
                    <tr key={a.productId} className="border-t border-zinc-100">
                      <td className={`py-1.5 pr-3 ${a.severity === "CRITICAL" ? "text-red-700" : ""}`}>{a.productTitle}</td>
                      <td className="py-1.5 text-right">{a.quantityAvailable}</td>
                      <td className="py-1.5 text-right text-zinc-600">
                        {Number.isFinite(a.daysUntilStockout) ? `~${Math.max(0, Math.floor(a.daysUntilStockout))} დღე` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-caption text-zinc-500">
        ზღვრები იცვლება <Link href="/admin/settings" className="underline underline-offset-2">პარამეტრებში</Link>.
      </p>
    </Page>
  );
}
