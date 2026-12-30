"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  NoticeBanner,
  Reveal,
} from "@/components/ui";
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
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-14">
      <Reveal>
        <Card tone="peach" className="space-y-5 shadow-brutal-xl sm:p-8">
          <div className="space-y-2">
            <Badge tone="ink">Account Recovery</Badge>
            <h1 className="text-4xl text-ink sm:text-5xl">Forgot password</h1>
            <p className="text-sm font-semibold text-ink/80">
              We&apos;ll send a single-use password reset link if your email is registered.
            </p>
          </div>

          {error && <ErrorBanner message={error} />}

          {done ? (
            <NoticeBanner data-testid="forgot-sent">
              If an account exists for that email, a single-use password reset link has been sent.
            </NoticeBanner>
          ) : (
            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label="Email">
                <Input
                  type="email"
                  required
                  autoComplete="email"
                  data-testid="forgot-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@organization.pk"
                />
              </FieldLabel>
              <Button
                type="submit"
                variant="gold"
                size="lg"
                disabled={busy}
                data-testid="forgot-submit"
                className="w-full"
              >
                {busy ? "Sending..." : "Send reset link"}
              </Button>
            </form>
          )}

          <p className="border-t-2 border-ink/15 pt-4 text-xs font-bold">
            <Link href="/login" className="underline hover:text-forest">
              Back to sign in
            </Link>
          </p>
        </Card>
      </Reveal>
    </main>
  );
}
