import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { pageAccess } from "@/lib/admin-auth";
import { getCustomer } from "@/services/customers/customer.service";
import { CustomerOrders, StandingBadge } from "@/components/admin/customers/CustomerOrders";
import { Page } from "@/components/admin/ui/page";
import { Stat, StatGrid } from "@/components/admin/ui/stat";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDate } from "@/lib/format-date";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/alert";
import { BlockButton } from "@/components/admin/customers/BlockButton";
import { getBlocklist } from "@/services/customers/blocklist.service";
import { findBlocked } from "@/lib/blocklist";

export const metadata = { title: "მყიდველი" };
export const dynamic = "force-dynamic";

/** Everything one phone number has ordered: is this a buyer to trust with a parcel? */
export default async function CustomerPage({ params }: { params: Promise<{ phone: string }> }) {
  await pageAccess("customers");
  const customer = await getCustomer(decodeURIComponent((await params).phone));
  if (!customer) notFound();
  const { summary: s } = customer;
  const blocked = findBlocked(await getBlocklist(), customer.phone);

  return (
    <Page
      title={<span className="flex flex-wrap items-center gap-2">{customer.name}<StandingBadge standing={s.standing} />{blocked && <Badge tone="critical">შავ სიაშია</Badge>}</span>}
      subtitle={<>
        <Link href="/admin/orders" className="hover:underline">შეკვეთები</Link> / მყიდველი · {formatPhone(customer.phone)}
        {s.first && <> · პირველად {formatDate(s.first)}</>}
      </>}
      actions={<>
        <BlockButton phone={customer.phone} name={customer.name} blocked={blocked != null} />
        <Button variant="outline" asChild>
          <a href={`tel:${customer.phone}`}><Phone />დარეკვა</a>
        </Button>
      </>}
    >
      {blocked && (
        <Banner tone="critical" title="ეს ნომერი შავ სიაშია">
          {blocked.note || "მიზეზი მითითებული არ არის."}{blocked.at && ` დაემატა ${formatDate(blocked.at)}.`}
        </Banner>
      )}
      <StatGrid>
        <Stat label="შეკვეთა და განაცხადი" value={String(s.orders)} hint={s.open > 0 ? `${s.open} მიმდინარე` : "მიმდინარე არ არის"} />
        <Stat label="მიტანილი" value={String(s.delivered)} hint={s.spent > 0 ? `გადაიხადა ${formatMoney(s.spent)}` : "ჯერ არაფერი უყიდია"} />
        <Stat label="უკან მოვიდა" value={String(s.failed)} tone={s.failed > 0 ? "critical" : "default"}
          hint={s.refusalRate == null ? "გაგზავნილი ამანათი ჯერ არ ჰქონია" : `${s.refusalRate.toFixed(0)}% გაგზავნილებიდან${s.lost > 0 ? ` · დაიკარგა ${formatMoney(s.lost)}` : ""}`} />
        <Stat label="გაუქმდა ზარზე" value={String(s.cancelled)} hint="დადასტურებამდე გაუქმებული განაცხადები" />
      </StatGrid>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader><CardTitle>შეკვეთები</CardTitle></CardHeader>
          <div className="border-t border-zinc-200"><CustomerOrders orders={customer.orders} /></div>
        </Card>
        <Card>
          <CardHeader><CardTitle>მონაცემები</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-caption text-zinc-500">ტელეფონი</p>
              <p className="tabular-nums">{formatPhone(customer.phone)}</p>
            </div>
            {customer.names.length > 1 && (
              <div>
                <p className="text-caption text-zinc-500">სახელები, რომლითაც შეუკვეთა</p>
                <p>{customer.names.join(", ")}</p>
              </div>
            )}
            <div>
              <p className="text-caption text-zinc-500">{customer.places.length > 1 ? "მისამართები" : "მისამართი"}</p>
              {customer.places.length === 0 ? <p className="text-zinc-500">მითითებული არ არის</p>
                : <ul>{customer.places.map((p) => <li key={p}>{p}</li>)}</ul>}
            </div>
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
