"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("auth.reset");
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
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : t("errorFallback"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-14">
      <Reveal>
        <Card tone="cream" className="space-y-5 shadow-brutal-xl sm:p-8">
          <div className="space-y-2">
            <Badge tone="ink">{t("badge")}</Badge>
            <h1 className="text-4xl text-ink sm:text-5xl">{t("title")}</h1>
            <p className="text-sm font-semibold text-ink/80">{t("subtitle")}</p>
          </div>

          {error && <ErrorBanner message={error} />}

          {done ? (
            <div className="space-y-4">
              <Stamp label={t("stamp")} tone="avail" />
              <NoticeBanner data-testid="reset-success">{t("successNotice")}</NoticeBanner>
              <ButtonLink href="/login" variant="gold" size="lg" className="w-full">
                {t("signInNew")}
              </ButtonLink>
            </div>
          ) : (
            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label={t("tokenLabel")}>
                <Input
                  type="text"
                  dir="ltr"
                  required
                  data-testid="reset-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </FieldLabel>
              <FieldLabel label={t("newPasswordLabel")} hint={t("minCharsHint")}>
                <Input
                  type="password"
                  dir="ltr"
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
                {busy ? t("submitting") : t("submit")}
              </Button>
            </form>
          )}

          <p className="border-t-2 border-ink/15 pt-4 text-xs font-bold">
            <Link href="/login" className="underline hover:text-forest">
              {t("backToSignIn")}
            </Link>
          </p>
        </Card>
      </Reveal>
    </main>
  );
}

export default function ResetPasswordPage() {
  const t = useTranslations("auth.reset");
  return (
    <Suspense fallback={<LoadingState label={t("loading")} cards={1} />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
