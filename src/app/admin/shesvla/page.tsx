"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { loginAdmin } from "@/actions/admin/auth-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/admin/ui/field";

export default function LoginPage() {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await loginAdmin(password, name);
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push(res.home);
      router.refresh();
    } catch {
      setError("დაფიქსირდა შეცდომა. სცადეთ თავიდან.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-root flex min-h-dvh items-center justify-center bg-zinc-100 px-4 text-body text-zinc-900">
      <form onSubmit={handleLogin} className="w-full max-w-[360px] space-y-4 rounded-xl border border-zinc-200 bg-white p-6">
        <div>
          <h1 className="text-title font-bold">ადმინისტრაცია</h1>
          <p className="mt-0.5 text-zinc-500">შეიყვანეთ თქვენი სახელი და პაროლი.</p>
        </div>
        <Field label="სახელი" htmlFor="name" hint="მფლობელი ამ ველს ცარიელს ტოვებს.">
          <Input id="name" autoComplete="username" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="პაროლი" htmlFor="password" error={error || undefined}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Button type="submit" className="w-full" loading={loading} disabled={!password}>შესვლა</Button>
      </form>
    </div>
  );
}
