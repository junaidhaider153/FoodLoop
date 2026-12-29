"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiClient, ApiError } from "@/lib/api-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiClient.forgotPassword(email);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Request failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-sm space-y-4 p-4">
      <h1 className="text-xl font-semibold">Forgot Password</h1>
      {error && <p role="alert" className="border p-2 text-sm">{error}</p>}
      {done ? (
        <p role="status" className="border p-2 text-sm">
          If an account exists for that email, a single-use password reset link has been sent.
        </p>
      ) : (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 text-sm">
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
          <button type="submit" disabled={busy} className="w-full border p-2">
            {busy ? "Sending..." : "Send reset link"}
          </button>
        </form>
      )}
      <p className="text-xs">
        <Link href="/login" className="underline">Back to login</Link>
      </p>
    </main>
  );
}
