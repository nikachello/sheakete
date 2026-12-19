import { pageAccess } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/format-date";
import { ROLE_HINTS, ROLE_LABELS, STAFF_ROLES } from "@/lib/staff";
import { recentAudit } from "@/services/staff/audit.service";
import { Page, EmptyState } from "@/components/admin/ui/page";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StaffCard } from "@/components/admin/staff/StaffCard";

export const metadata = { title: "თანამშრომლები" };

export const dynamic = "force-dynamic";

const AUDIT_ROWS = 200;

export default async function StaffPage() {
  await pageAccess("staff");
  const [staff, log] = await Promise.all([
    prisma.staff.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    recentAudit(AUDIT_ROWS),
  ]);

  return (
    <Page title="თანამშრომლები" subtitle="ვის აქვს წვდომა და ვინ რა გააკეთა.">
      <StaffCard
        staff={staff.map((s) => ({
          id: s.id, name: s.name, role: s.role, active: s.active,
          lastLogin: s.lastLoginAt ? formatDateTime(s.lastLoginAt) : null,
        }))}
      />

      <Card>
        <CardHeaderRow title="როლები" description="თქვენ, როგორც მფლობელი, ყველაფერს ხედავთ და შედიხართ სახელის გარეშე, მთავარი პაროლით." />
        <CardContent>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
            {STAFF_ROLES.map((r) => (
              <div key={r} className="contents">
                <dt className="font-bold">{ROLE_LABELS[r]}</dt>
                <dd className="text-zinc-700">{ROLE_HINTS[r]}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeaderRow
          title="მოქმედებების ჟურნალი"
          description={`ბოლო ${AUDIT_ROWS} ჩანაწერი: შესვლები, ფული, მარაგი, პარამეტრები, თანამშრომლები. შეკვეთის ცვლილებები თავად შეკვეთის ისტორიაშია, შემსრულებლის სახელით.`}
        />
        {log.length === 0 ? (
          <CardContent><EmptyState>ჩანაწერები ჯერ არ არის.</EmptyState></CardContent>
        ) : (
          <TableBox className="border-t border-zinc-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-44">დრო</TableHead>
                  <TableHead className="w-44">ვინ</TableHead>
                  <TableHead>რა გააკეთა</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {log.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap text-zinc-500">{formatDateTime(e.createdAt)}</TableCell>
                    <TableCell>{e.actor}</TableCell>
                    <TableCell>{e.summary}</TableCell>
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
