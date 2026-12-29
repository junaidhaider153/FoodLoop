"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(email, password);
      if (user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN") {
        router.push("/admin/organizations");
      } else if (user.memberships.length === 0) {
        router.push("/onboarding");
      } else if (user.memberships[0]?.organizationType === "FOOD_DONOR") {
        router.push("/donor/listings");
      } else {
        router.push("/ngo/discover");
      }
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Login failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-sm space-y-4 p-4">
      <h1 className="text-xl font-semibold">Login</h1>
      {error && <p role="alert" className="border p-2 text-sm">{error}</p>}
      <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 text-sm">
        <label className="block">
          <span>Email</span>
          <input
            type="email"
            required
            data-testid="login-email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>
        <label className="block">
          <span>Password</span>
          <input
            type="password"
            required
            data-testid="login-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>
        <button type="submit" disabled={busy} data-testid="login-submit" className="w-full border p-2">
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
      <div className="flex justify-between text-xs">
        <Link href="/register" className="underline">Create account</Link>
        <Link href="/forgot-password" className="underline">Forgot password?</Link>
      </div>
    </main>
  );
}
