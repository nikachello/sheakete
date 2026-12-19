"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createStaff, resetStaffPassword, updateStaff } from "@/actions/admin/staff-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, NativeSelect } from "@/components/admin/ui/field";
import { EmptyState } from "@/components/admin/ui/page";
import { MIN_PASSWORD_LENGTH, ROLE_HINTS, ROLE_LABELS, STAFF_ROLES, type StaffRole } from "@/lib/staff";

export type StaffRow = { id: string; name: string; role: StaffRole; active: boolean; lastLogin: string | null };

const failed = { success: false as const, error: "დაფიქსირდა შეცდომა" };

function RoleSelect({ value, onChange, id }: { value: StaffRole; onChange: (r: StaffRole) => void; id?: string }) {
  return (
    <NativeSelect id={id} value={value} aria-label="როლი" onChange={(e) => onChange(e.target.value as StaffRole)}>
      {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
    </NativeSelect>
  );
}

function Row({ staff }: { staff: StaffRow }) {
  const [role, setRole] = useState(staff.role);
  const [active, setActive] = useState(staff.active);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const dirty = role !== staff.role || active !== staff.active;

  const save = async () => {
    setSaving(true);
    const res = await updateStaff({ id: staff.id, role, active }).catch(() => failed);
    setSaving(false);
    if (!res.success) { toast.error(res.error); return; }
    toast.success("შენახულია");
  };

  const reset = async () => {
    setSaving(true);
    const res = await resetStaffPassword({ id: staff.id, password }).catch(() => failed);
    setSaving(false);
    if (!res.success) { toast.error(res.error); return; }
    setPassword(null);
    toast.success(`${staff.name}: პაროლი შეიცვალა`);
  };

  return (
    <TableRow>
      <TableCell className="font-bold">{staff.name}</TableCell>
      <TableCell className="w-44"><RoleSelect value={role} onChange={setRole} /></TableCell>
      <TableCell className="text-center">
        <input type="checkbox" className="size-4 accent-zinc-900" aria-label="წვდომა ჩართულია" checked={active}
          onChange={(e) => setActive(e.target.checked)} />
      </TableCell>
      <TableCell className="text-zinc-500">{staff.lastLogin ?? "ჯერ არ შესულა"}</TableCell>
      <TableCell>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {password === null ? (
            <Button size="sm" variant="outline" onClick={() => setPassword("")}>პაროლის შეცვლა</Button>
          ) : (
            <>
              <Input className="h-7 w-40" type="text" autoComplete="off" aria-label="ახალი პაროლი" placeholder="ახალი პაროლი"
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button size="sm" onClick={reset} loading={saving} disabled={password.length < MIN_PASSWORD_LENGTH}>შეცვლა</Button>
              <Button size="sm" variant="ghost" onClick={() => setPassword(null)}>გაუქმება</Button>
            </>
          )}
          {dirty && <Button size="sm" onClick={save} loading={saving}>შენახვა</Button>}
        </div>
      </TableCell>
    </TableRow>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole>("OPERATOR");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const res = await createStaff({ name, password, role }).catch(() => failed);
    setSaving(false);
    if (!res.success) { setError(res.error); return; }
    toast.success(`${name.trim()} დაემატა`);
    onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-zinc-200 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="სახელი" htmlFor="staff-name" hint="ამ სახელით შევა სისტემაში">
          <Input id="staff-name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="როლი" htmlFor="staff-role" hint={ROLE_HINTS[role]}>
          <RoleSelect id="staff-role" value={role} onChange={setRole} />
        </Field>
        <Field label="პაროლი" htmlFor="staff-password" hint={`მინიმუმ ${MIN_PASSWORD_LENGTH} სიმბოლო. გადაეცით თანამშრომელს.`}>
          <Input id="staff-password" type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </div>
      {error && <p className="text-caption text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving} disabled={name.trim().length < 2 || password.length < MIN_PASSWORD_LENGTH}>დამატება</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>გაუქმება</Button>
      </div>
    </form>
  );
}

export function StaffCard({ staff }: { staff: StaffRow[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <CardHeaderRow
        title="თანამშრომლები"
        description="თითოეული თავისი სახელითა და პაროლით შედის და მხოლოდ თავისი როლის გვერდებს ხედავს. გათიშული თანამშრომელი მაშინვე კარგავს წვდომას."
        actions={!adding && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus />თანამშრომლის დამატება</Button>}
      />
      {adding && <AddForm onDone={() => setAdding(false)} />}
      {staff.length === 0 ? (
        !adding && <CardContent><EmptyState>ჯერ მხოლოდ თქვენ გაქვთ წვდომა.</EmptyState></CardContent>
      ) : (
        <TableBox className="border-t border-zinc-200">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>სახელი</TableHead>
                <TableHead>როლი</TableHead>
                <TableHead className="text-center">წვდომა</TableHead>
                <TableHead>ბოლო შესვლა</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.map((s) => <Row key={`${s.id}:${s.role}:${s.active}`} staff={s} />)}
            </TableBody>
          </Table>
        </TableBox>
      )}
    </Card>
  );
}
