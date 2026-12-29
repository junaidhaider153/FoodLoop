"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { apiClient, ApiError } from "@/lib/api-client";

function VerifyEmailForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(params.get("token") ?? "");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiClient.verifyEmail(token);
      setVerified(true);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-sm space-y-4 p-4">
      <h1 className="text-xl font-semibold">Verify Email</h1>
      {error && <p role="alert" className="border p-2 text-sm">{error}</p>}
      {verified ? (
        <p role="status" className="border p-2 text-sm">
          Email verified. <Link href="/onboarding" className="underline">Continue to onboarding</Link>.
        </p>
      ) : (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 text-sm">
          <label className="block">
            <span>Verification Token</span>
            <input
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <button type="submit" disabled={busy} className="w-full border p-2">
            {busy ? "Verifying..." : "Verify email"}
          </button>
        </form>
      )}
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<main className="p-4 text-sm">Loading...</main>}>
      <VerifyEmailForm />
    </Suspense>
  );
}
