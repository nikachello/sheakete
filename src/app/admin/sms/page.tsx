import Link from "next/link";
import { pageAccess } from "@/lib/admin-auth";
import { formatDateTime } from "@/lib/format-date";
import { formatPhone } from "@/lib/phone";
import { orderedProducts, recentSms } from "@/services/sms/sms-audience.service";
import { SmsComposer } from "@/components/admin/sms/SmsComposer";
import { SMS_KIND_LABELS, SMS_STATUS } from "@/components/admin/sms/OrderSmsCard";
import { Page, EmptyState } from "@/components/admin/ui/page";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "SMS" };

export const dynamic = "force-dynamic";

const LOG_ROWS = 200;

/** Custom SMS to chosen customers, and the log of every SMS the shop sent. */
export default async function SmsPage() {
  await pageAccess("sms");
  const [products, log] = await Promise.all([orderedProducts(), recentSms(LOG_ROWS)]);

  return (
    <Page title="SMS" subtitle="მყიდველებისთვის SMS-ის გაგზავნა და ყველა გაგზავნილი SMS.">
      <SmsComposer products={products} smsOn={!!process.env.SMSOFFICE_API_KEY} />

      <Card>
        <CardHeaderRow
          title="გაგზავნილი SMS"
          description={`ბოლო ${LOG_ROWS}: ავტომატური (შეკვეთა მიღებულია, გამოგზავნილია) და ხელით გაგზავნილი.`}
        />
        {log.length === 0 ? (
          <CardContent><EmptyState>SMS ჯერ არ გაგზავნილა.</EmptyState></CardContent>
        ) : (
          <TableBox className="border-t border-zinc-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-36">დრო</TableHead>
                  <TableHead className="w-36">ნომერი</TableHead>
                  <TableHead className="w-36">სახეობა</TableHead>
                  <TableHead className="w-32">სტატუსი</TableHead>
                  <TableHead>ტექსტი</TableHead>
                  <TableHead className="w-32">ვინ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {log.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-nowrap text-zinc-500">{formatDateTime(m.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {m.orderId
                        ? <Link href={`/admin/orders/${m.orderId}`} className="underline underline-offset-2">{formatPhone(m.phone.slice(3))}</Link>
                        : formatPhone(m.phone.slice(3))}
                    </TableCell>
                    <TableCell>{SMS_KIND_LABELS[m.kind]}</TableCell>
                    <TableCell><Badge tone={SMS_STATUS[m.status].tone}>{SMS_STATUS[m.status].label}</Badge></TableCell>
                    <TableCell>
                      {m.text}
                      {m.error && <p className="text-caption text-red-700">{m.error}</p>}
                    </TableCell>
                    <TableCell className="text-zinc-600">{m.actor === "website" ? "საიტი" : m.actor}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableBox>
        )}
      </Card>
    </Page>
  );
}
