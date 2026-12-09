"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { loginAdmin } from "@/actions/admin/auth-actions";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await loginAdmin(password);
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push("/admin/dashboard");
      router.refresh();
    } catch {
      setError("დაფიქსირდა შეცდომა. სცადეთ თავიდან.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100">
      <form
        onSubmit={handleLogin}
        className="p-8 bg-white rounded-xl shadow-md"
      >
        <h1 className="text-2xl font-bold mb-4">ადმინისტრაცია</h1>
        <input
          type="password"
          placeholder="შეიყვანეთ პაროლი"
          className="border p-2 rounded w-full mb-4"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="text-sm text-red-600 mb-4">{error}</p>}
        <button
          disabled={loading}
          className="w-full bg-[#8B5E3C] text-white py-2 rounded disabled:opacity-60"
        >
          შესვლა
        </button>
      </form>
    </div>
  );
}
