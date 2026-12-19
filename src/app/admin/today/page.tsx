import Link from "next/link";
import type { Order } from "@prisma-client";
import { requireAdmin } from "@/lib/admin-auth";
import { getToday } from "@/services/today/today.service";
import { getSettings } from "@/services/settings/settings.service";
import { ageLabel, leadWaitingTooLong } from "@/lib/today";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { LeadActions } from "@/components/admin/leads/table/columns";
import { OrderStageCell } from "@/components/admin/orders/table/OrderStageCell";
import { OrderHistoryButton } from "@/components/admin/orders/OrderHistoryDialog";
import { OrderEditButton } from "@/components/admin/orders/OrderEditDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";

export const dynamic = "force-dynamic";

const money = formatMoney;

function Tile({ label, value, hint, tone = "default", href }: {
  label: string; value: string | number; hint?: string; tone?: "default" | "warn" | "ok"; href: string;
}) {
  const toneClass = tone === "warn" ? "border-amber-300 bg-amber-50" : tone === "ok" ? "border-green-200 bg-green-50" : "bg-white";
  return (
    <a href={href} className={`rounded-xl border p-4 hover:shadow-sm transition ${toneClass}`}>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="text-2xl font-bold mt-1">{value}</div>
      {hint && <div className="text-xs text-zinc-600 mt-1">{hint}</div>}
    </a>
  );
}

/** One "today vs an average day" figure; red when today is well below (or, for refusals, above) normal. */
function Pulse({ label, today, avg, inverse = false }: { label: string; today: number; avg: number; inverse?: boolean }) {
  const off = avg >= 1 && (inverse ? today > avg * 1.5 : today < avg * 0.5);
  return (
    <span>
      {label}: <b className={off ? "text-red-600" : undefined}>{today}</b>{" "}
      <span className="text-zinc-400">({avg})</span>
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-green-700 py-2">✓ {children}</p>;
}

function Late({ children }: { children: React.ReactNode }) {
  return <span className="text-xs font-semibold text-red-600">{children}</span>;
}

/** One person/order row: who, what, how long, and the actions. */
function Row({ order, meta, actions }: { order: Order; meta: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b last:border-0 py-3 md:flex-row md:items-center md:justify-between">
      <div className="flex items-start gap-1 min-w-0">
        <OrderEditButton order={order} />
        <OrderHistoryButton orderId={order.id} title={order.customerName} />
        <div className="min-w-0">
          <div className="font-medium truncate">
            {order.customerName}{" "}
            <a href={`tel:${order.customerPhone}`} className="text-blue-600 hover:underline text-sm font-normal">
              {order.customerPhone}
            </a>
          </div>
          <div className="text-xs text-zinc-500 truncate">
            {[order.productTitle, order.comboDetails, order.expectedPrice ? money(order.expectedPrice) : null, order.city]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div className="text-xs mt-0.5">{meta}</div>
        </div>
      </div>
      <div className="shrink-0">{actions}</div>
    </div>
  );
}

export default async function TodayPage() {
  await requireAdmin();
  const [data, { timeZone }] = await Promise.all([getToday(), getSettings()]);
  const { now, thresholds: t, calls, ship, transit, money: owes, pulse, stock, activity } = data;

  const when = (d: Date) =>
    d.toLocaleString("ka-GE", { timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const callCount = calls.due.length + calls.newLeads.length + calls.noAnswer.length;
  const lateShip = ship.orders.filter((o) => o.late).length;
  const lateTransit = transit.filter((o) => o.late).length;

  return (
    <div className="space-y-6 pb-10 max-w-6xl">
      <div>
        <h1 className="text-3xl font-bold">დღეს</h1>
        <p className="text-sm text-zinc-500">
          {now.toLocaleDateString("ka-GE", { timeZone, weekday: "long", day: "numeric", month: "long" })}
        </p>
      </div>

      {/* What needs doing, at a glance */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile href="#calls" label="დასარეკი" value={callCount}
          hint={calls.due.length ? `${calls.due.length} გადარეკვა დროშია` : undefined}
          tone={callCount ? "warn" : "ok"} />
        <Tile href="#ship" label="გასაგზავნი" value={ship.orders.length}
          hint={lateShip ? `${lateShip} აგვიანებს (> ${t.shipWithinHours} სთ)` : undefined}
          tone={lateShip ? "warn" : ship.orders.length ? "default" : "ok"} />
        <Tile href="#transit" label="კურიერთან" value={transit.length}
          hint={lateTransit ? `${lateTransit} > ${t.transitAlertDays} დღე` : undefined}
          tone={lateTransit ? "warn" : "default"} />
        <Tile href="#money" label="კურიერი გმართებთ" value={money(owes.amount)}
          hint={owes.overdueCount ? `${money(owes.overdueAmount)} > ${t.remittanceAlertDays} დღე` : `${owes.count} შეკვეთა`}
          tone={owes.overdueCount ? "warn" : "default"} />
      </div>

      {/* Business stopped? The loudest thing on the screen. */}
      {activity.quiet && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p className="font-semibold">
            {activity.lastLeadAt
              ? `ბოლო ${ageLabel(activity.lastLeadAt, now)} ახალი ლიდი არ შემოსულა`
              : "ლიდი ჯერ არ შემოსულა"}
          </p>
          <p className="mt-0.5">
            {activity.lastLeadAt && <>ბოლო ლიდი: {when(activity.lastLeadAt)}. </>}
            {activity.lastConfirmedAt && <>ბოლო დადასტურება: {when(activity.lastConfirmedAt)}. </>}
            შეამოწმეთ რეკლამა და საიტის ფორმა.
          </p>
        </div>
      )}

      {/* Today so far, against an average day of the last week */}
      <div className="bg-white border rounded-xl px-4 py-3 text-sm text-zinc-600 space-y-2">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <Pulse label="ახალი ლიდი" today={pulse.leadsToday} avg={pulse.week.leads} />
          <Pulse label="დადასტურდა" today={pulse.confirmed} avg={pulse.week.confirmed} />
          <Pulse label="გაიგზავნა" today={pulse.shipped} avg={pulse.week.shipped} />
          <Pulse label="მიტანილი" today={pulse.delivered} avg={pulse.week.delivered} />
          <Pulse label="უარი" today={pulse.refused} avg={pulse.week.refused} inverse />
        </div>
        <p className="text-xs text-zinc-400">
          ფრჩხილებში: საშუალო დღეში ბოლო 7 დღეში · გუშინ {pulse.leadsYesterday} ლიდი ·{" "}
          დადასტურების მაჩვენებელი (30 დღე):{" "}
          <Link href="/admin/leads" className="underline">
            {activity.confirmationRate == null ? "—" : `${activity.confirmationRate.toFixed(0)}%`}
          </Link>{" "}
          ({activity.confirmed30} დადასტურდა, {activity.cancelled30} გაუქმდა)
        </p>
      </div>

      {/* 1. Calls */}
      <Card id="calls">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>დასარეკი</CardTitle>
          {callCount > 0 && (
            <Link href="/admin/calls" className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700">
              ზარების დაწყება →
            </Link>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          <section>
            <h3 className="text-sm font-semibold mb-1">გადარეკვა დღეს ({calls.due.length})</h3>
            {calls.due.length === 0 ? <Empty>დღეს გადასარეკი არ არის{calls.later ? ` · მომავალში ${calls.later}` : ""}</Empty> :
              calls.due.map((o) => {
                const overdue = o.followUpAt != null && o.followUpAt < now;
                return (
                  <Row key={o.id} order={o}
                    meta={o.followUpAt
                      ? overdue ? <Late>დრო გავიდა: {when(o.followUpAt)}</Late> : <span className="text-zinc-600">{when(o.followUpAt)}</span>
                      : <Late>დრო მითითებული არ არის</Late>}
                    actions={<LeadActions lead={o} />} />
                );
              })}
          </section>

          <section>
            <h3 className="text-sm font-semibold mb-1">ახალი ლიდები ({calls.newLeads.length})</h3>
            {calls.newLeads.length === 0 ? <Empty>ყველა ახალ ლიდს დაურეკეთ</Empty> :
              calls.newLeads.map((o) => (
                <Row key={o.id} order={o}
                  meta={<span className={leadWaitingTooLong(o.createdAt, t, now) ? "text-red-600 font-semibold" : "text-zinc-600"}>
                    ელოდება {ageLabel(o.createdAt, now)}
                  </span>}
                  actions={<LeadActions lead={o} />} />
              ))}
          </section>

          <section>
            <h3 className="text-sm font-semibold mb-1">არ უპასუხეს — სცადეთ ისევ ({calls.noAnswer.length})</h3>
            {calls.noAnswer.length === 0 ? <Empty>ცარიელია</Empty> :
              calls.noAnswer.map((o) => (
                <Row key={o.id} order={o}
                  meta={<span className="text-zinc-600">{o.tries}-ე მცდელობა · ბოლო {ageLabel(o.updatedAt, now)} წინ</span>}
                  actions={<LeadActions lead={o} />} />
              ))}
          </section>
        </CardContent>
      </Card>

      {/* 2. Pack & ship */}
      <Card id="ship">
        <CardHeader>
          <CardTitle>შესაფუთი და გასაგზავნი ({ship.orders.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {ship.packing.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {ship.packing.map((p) => (
                <span key={p.title} className="rounded-full bg-zinc-100 px-3 py-1 text-sm">
                  {p.title}: <b>{p.units}</b>
                </span>
              ))}
            </div>
          )}
          {ship.orders.length === 0 ? <Empty>გასაგზავნი არაფერია</Empty> :
            ship.orders.map((o) => (
              <Row key={o.id} order={o}
                meta={o.late
                  ? <Late>დადასტურდა {ageLabel(o.since, now)} წინ — აგვიანებს</Late>
                  : <span className="text-zinc-600">დადასტურდა {ageLabel(o.since, now)} წინ{o.address ? ` · ${o.address}` : ""}</span>}
                actions={<OrderStageCell order={o} />} />
            ))}
        </CardContent>
      </Card>

      {/* 3. With the courier */}
      <Card id="transit">
        <CardHeader>
          <CardTitle>კურიერთან ({transit.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {transit.length === 0 ? <Empty>გზაში ამანათი არ არის</Empty> :
            transit.map((o) => (
              <Row key={o.id} order={o}
                meta={o.late
                  ? <Late>გზაშია {ageLabel(o.since, now)} — გადაამოწმეთ კურიერთან</Late>
                  : <span className="text-zinc-600">გზაშია {ageLabel(o.since, now)}</span>}
                actions={<OrderStageCell order={o} />} />
            ))}
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 gap-6">
        {/* 4. Money the courier holds */}
        <Card id="money">
          <CardHeader>
            <CardTitle>კურიერისგან მისაღები</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {owes.count === 0 && Math.abs(owes.amount) < 0.005 ? <Empty>კურიერი არაფერს გმართებთ</Empty> : (
              <>
                <p className={`text-2xl font-bold ${owes.amount < 0 ? "text-red-600" : ""}`}>{money(owes.amount)}</p>
                {owes.amount < 0 && <p className="text-red-600">კურიერს თქვენ მართებთ</p>}
                <p className="text-zinc-600">
                  {owes.count} შეკვეთა ჯერ არ ჩარიცხულა · ბალანსი კურიერის გვერდის მიხედვით
                  {owes.oldestDeliveredAt && ` · უძველესი ${ageLabel(owes.oldestDeliveredAt, now)} წინ`}
                </p>
                {owes.overdueCount > 0 && (
                  <p className="text-red-600 font-medium">
                    {money(owes.overdueAmount)} ({owes.overdueCount}) {t.remittanceAlertDays} დღეზე მეტია — მოითხოვეთ ჩარიცხვა
                  </p>
                )}
                <Link href="/admin/remittances" className="inline-block text-blue-600 hover:underline">
                  ჩარიცხვის დამატება →
                </Link>
              </>
            )}
          </CardContent>
        </Card>

        {/* 5. Stock */}
        <Card>
          <CardHeader>
            <CardTitle>მარაგი</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {stock.length === 0 ? <Empty>მარაგი საკმარისია</Empty> : (
              <ul className="space-y-1.5">
                {stock.map((a) => (
                  <li key={a.productId} className="flex justify-between gap-3">
                    <span className={a.severity === "CRITICAL" ? "text-red-600 font-medium" : ""}>{a.productTitle}</span>
                    <span className="text-zinc-600 whitespace-nowrap">
                      {a.quantityAvailable} ხელმისაწვდომი
                      {Number.isFinite(a.daysUntilStockout) && ` · ~${Math.max(0, Math.floor(a.daysUntilStockout))} დღე`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/admin/stocks" className="inline-block mt-3 text-blue-600 hover:underline">მარაგები →</Link>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-zinc-400">
        ზღვრები ({t.shipWithinHours} სთ / {t.transitAlertDays} დღე / {t.remittanceAlertDays} დღე) იცვლება{" "}
        <Link href="/admin/settings" className="underline">პარამეტრებში</Link>. სტატუსები: {STAGE_LABELS.CONFIRMED} → {STAGE_LABELS.SHIPPED} → {STAGE_LABELS.DELIVERED}.
      </p>
    </div>
  );
}
