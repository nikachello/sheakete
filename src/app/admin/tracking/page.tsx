import { createHash } from "node:crypto";
import Link from "next/link";
import { Page, EmptyState } from "@/components/admin/ui/page";
import { Field } from "@/components/admin/ui/field";
import { Banner } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { z } from "zod";
import { pageAccess } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { capiConfig } from "@/lib/meta/outbox";
import { attributionSchema } from "@/lib/meta/shared";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "Meta-ს თრექინგი" };

export const dynamic = "force-dynamic";

function databaseReference() {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    return createHash("sha256")
      .update(`${url.hostname.replace("-pooler", "")}${url.pathname}/${url.searchParams.get("schema") || "public"}`)
      .digest("hex").slice(0, 12);
  } catch { return "არ არის მითითებული"; }
}

const time = (value: Date | null) => value ? value.toISOString().replace("T", " ").slice(0, 19) : "—";

const STATUS_TONE: Record<string, BadgeTone> = {
  SENT: "success", PENDING: "info", FAILED: "critical", SUPPRESSED: "neutral", EXPIRED: "warning",
};

export default async function TrackingPage({ searchParams }: {
  searchParams: Promise<{ orderId?: string }>;
}) {
  await pageAccess("tracking");
  const { orderId: requestedId } = await searchParams;
  const id = z.string().uuid().safeParse(requestedId);
  const [order, events] = await Promise.all([
    id.success ? prisma.order.findUnique({
      where: { id: id.data },
      select: { id: true, type: true, status: true, attribution: true },
    }) : null,
    prisma.metaConversionEvent.findMany({
      where: id.success ? { orderId: id.data } : {},
      orderBy: { createdAt: "desc" }, take: 20,
      select: {
        id: true, orderId: true, eventName: true, status: true,
        attempts: true, occurredAt: true, sentAt: true, nextAttemptAt: true, lastError: true,
      },
    }),
  ]);
  const attribution = order ? attributionSchema.safeParse(order.attribution) : null;
  const purchase = events.find((event) => event.eventName === "Purchase");
  const yes = (on: boolean, note = "") => (on ? `კი${note}` : "არა");
  const config: [string, string][] = [
    ["Pixel / Dataset ID", process.env.NEXT_PUBLIC_META_PIXEL_ID || "აკლია"],
    ["Pixel ჩართულია", yes(process.env.NEXT_PUBLIC_META_ENABLED === "true")],
    ["CAPI ჩართულია", yes(process.env.META_CAPI_ENABLED === "true")],
    ["Access token", yes(!!process.env.META_CAPI_ACCESS_TOKEN, " (მნიშვნელობა დამალულია)")],
    ["Graph API ვერსია", process.env.META_GRAPH_API_VERSION || "აკლია"],
    ["სერვერის test event code", process.env.META_TEST_EVENT_CODE || "არ არის, მოვლენები production-შია"],
    ["გამგზავნი მზადაა", capiConfig() ? "კი" : "არა, კონფიგურაცია არასრულია ან გამორთულია"],
    ["Scheduler secret", yes(!!process.env.CRON_SECRET, " (მნიშვნელობა დამალულია)")],
    ["ბაზის იდენტიფიკატორი", databaseReference()],
  ];
  return (
    <Page
      title="Meta-ს თრექინგი"
      subtitle="ამ დეპლოიმენტის მიწოდების ინფორმაცია, მხოლოდ სანახავად. დრო UTC-ით. ტოკენები და მომხმარებლის მონაცემები დამალულია."
    >
      <Card>
        <CardHeader><CardTitle>კონფიგურაცია</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {config.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-caption text-zinc-500">{label}</dt>
                <dd className="break-all">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <form action="/admin/tracking" method="get">
            <Field label="შეკვეთის ID" htmlFor="orderId" error={requestedId && !id.success ? "შეიყვანეთ სწორი UUID." : undefined}>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input id="orderId" name="orderId" defaultValue={requestedId || ""} placeholder="ჩასვით შეკვეთის UUID" className="min-w-0 flex-1 font-mono" />
                <Button type="submit">შემოწმება</Button>
                <Button variant="outline" asChild><Link href="/admin/tracking">ბოლო მოვლენები</Link></Button>
              </div>
            </Field>
          </form>
        </CardContent>
      </Card>

      {id.success && (
        !order ? (
          <Banner tone="warning">ეს შეკვეთა ამ დეპლოიმენტის ბაზაში არ არსებობს.</Banner>
        ) : (
          <Card>
            <CardHeader><CardTitle>შეკვეთის თრექინგი</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
                <div><dt className="text-caption text-zinc-500">ტიპი / სტატუსი</dt><dd>{order.type} / {order.status}</dd></div>
                <div>
                  <dt className="text-caption text-zinc-500">Attribution</dt>
                  <dd>{attribution?.success
                    ? <Badge tone="success">სწორია ({attribution.data.trackingMode})</Badge>
                    : <Badge tone="critical">აკლია ან არასწორია</Badge>}</dd>
                </div>
                <div>
                  <dt className="text-caption text-zinc-500">Purchase</dt>
                  <dd>{purchase ? <Badge tone={STATUS_TONE[purchase.status] ?? "neutral"}>{purchase.status}</Badge> : "არ არის ჩაწერილი"}</dd>
                </div>
              </dl>
              <p className="mt-3 text-caption text-zinc-500">
                {!attribution?.success && "Attribution-ის გარეშე ეს შეკვეთა კონვერსიას ვერ შექმნის. "}
                {purchase
                  ? purchase.status === "SENT"
                    ? "Meta-მ მოვლენა მიიღო. შეამოწმეთ dataset და test/production ხედი ზემოთ."
                    : "მიწოდების სტატუსი და შეცდომა იხილეთ ქვემოთ."
                  : order.type === "LEAD"
                    ? "ლიდი ჯერ შეკვეთად არ ქცეულა."
                    : "დადასტურებისას რიგში არ ჩადგა. ეს Meta-ს მიწოდების შეცდომისგან განსხვავდება."}
              </p>
            </CardContent>
          </Card>
        )
      )}

      <Card>
        <CardHeader><CardTitle>{id.success ? "შეკვეთის მოვლენები" : "ბოლო მოვლენები"}</CardTitle></CardHeader>
        {events.length === 0 ? (
          <CardContent><EmptyState>მოვლენები არ არის.</EmptyState></CardContent>
        ) : (
          <TableBox className="max-h-[calc(100dvh-8rem)] border-t border-zinc-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead stickyLeft>შეკვეთა</TableHead>
                  <TableHead>მოვლენა</TableHead>
                  <TableHead>სტატუსი</TableHead>
                  <TableHead numeric>ცდა</TableHead>
                  <TableHead>მოხდა</TableHead>
                  <TableHead>გაიგზავნა</TableHead>
                  <TableHead>შემდეგი ცდა</TableHead>
                  <TableHead>ბოლო შეცდომა</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((event) => (
                  <TableRow key={event.id}>
                    <TableCell stickyLeft className="font-mono">
                      <Link className="underline underline-offset-2" href={`/admin/tracking?orderId=${event.orderId}`}>{event.orderId.slice(0, 8)}</Link>
                    </TableCell>
                    <TableCell>{event.eventName}</TableCell>
                    <TableCell><Badge tone={STATUS_TONE[event.status] ?? "neutral"}>{event.status}</Badge></TableCell>
                    <TableCell numeric>{event.attempts}</TableCell>
                    <TableCell>{time(event.occurredAt)}</TableCell>
                    <TableCell>{time(event.sentAt)}</TableCell>
                    <TableCell>{event.status === "PENDING" ? time(event.nextAttemptAt) : "—"}</TableCell>
                    <TableCell className="max-w-[360px] truncate" title={event.lastError || undefined}>{event.lastError || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableBox>
        )}
      </Card>

      <p className="text-caption text-zinc-500">
        SENT: Meta-მ მიწოდება მიიღო, თუმცა რეკლამაზე მიბმას არ იძლევა გარანტიას. Test Events-ს სჭირდება შესაბამისი სერვერის test code.
        PENDING: ელოდება დამუშავებას ან ხელახალ ცდას. FAILED: შეცდომა შესამოწმებელია. SUPPRESSED: შეჩერდა უარის ან attribution-ის
        არქონის გამო. EXPIRED: მიწოდების ვადა გავიდა. ეს გვერდი მოვლენებს ხელახლა არ აგზავნის.
      </p>
    </Page>
  );
}
