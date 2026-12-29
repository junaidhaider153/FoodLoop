"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { apiClient, ApiError } from "@/lib/api-client";

function ResetPasswordForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(params.get("token") ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiClient.resetPassword(token, newPassword);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Reset failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-sm space-y-4 p-4">
      <h1 className="text-xl font-semibold">Reset Password</h1>
      {error && <p role="alert" className="border p-2 text-sm">{error}</p>}
      {done ? (
        <p role="status" className="border p-2 text-sm">
          Password updated and all prior sessions revoked. <Link href="/login" className="underline">Sign in</Link>.
        </p>
      ) : (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 text-sm">
          <label className="block">
            <span>Reset Token</span>
            <input
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>New Password (min 10 chars)</span>
            <input
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <button type="submit" disabled={busy} className="w-full border p-2">
            {busy ? "Resetting..." : "Set new password"}
          </button>
        </form>
      )}
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="p-4 text-sm">Loading...</main>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
