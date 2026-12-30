"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  NoticeBanner,
  Reveal,
  Stamp,
} from "@/components/ui";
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
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-14">
      <Reveal>
        <Card tone="cream" className="space-y-5 shadow-brutal-xl sm:p-8">
          <div className="space-y-2">
            <Badge tone="ink">Single-Use Link</Badge>
            <h1 className="text-4xl text-ink sm:text-5xl">Reset password</h1>
            <p className="text-sm font-semibold text-ink/80">
              Setting a new password automatically revokes all previous refresh sessions.
            </p>
          </div>

          {error && <ErrorBanner message={error} />}

          {done ? (
            <div className="space-y-4">
              <Stamp label="Updated" tone="avail" />
              <NoticeBanner data-testid="reset-success">
                Password updated and all prior sessions revoked.
              </NoticeBanner>
              <ButtonLink href="/login" variant="gold" size="lg" className="w-full">
                Sign in with new password
              </ButtonLink>
            </div>
          ) : (
            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label="Reset Token">
                <Input
                  type="text"
                  required
                  data-testid="reset-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </FieldLabel>
              <FieldLabel label="New Password" hint="Minimum 10 characters">
                <Input
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  data-testid="reset-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </FieldLabel>
              <Button
                type="submit"
                variant="forest"
                size="lg"
                disabled={busy}
                data-testid="reset-submit"
                className="w-full"
              >
                {busy ? "Resetting..." : "Set new password"}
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

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading password reset..." cards={1} />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
