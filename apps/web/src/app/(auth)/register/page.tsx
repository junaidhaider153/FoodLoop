"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({
        fullName,
        email,
        password,
        phone: phone.trim() || undefined,
      });
      router.push("/onboarding");
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Registration failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-sm space-y-4 p-4">
      <h1 className="text-xl font-semibold">Register</h1>
      {error && <p role="alert" className="border p-2 text-sm">{error}</p>}
      <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 text-sm">
        <label className="block">
          <span>Full Name</span>
          <input
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>
        <label className="block">
          <span>Email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>
        <label className="block">
          <span>Phone (optional)</span>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1 w-full border p-2"
            placeholder="+923001234567"
          />
        </label>
        <label className="block">
          <span>Password (min 10 chars)</span>
          <input
            type="password"
            required
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>
        <button type="submit" disabled={busy} className="w-full border p-2">
          {busy ? "Creating account..." : "Create account"}
        </button>
      </form>
      <p className="text-xs">
        Already have an account? <Link href="/login" className="underline">Sign in</Link>
      </p>
    </main>
  );
}
