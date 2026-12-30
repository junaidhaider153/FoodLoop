"use client";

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

function VerifyEmailForm() {
  const t = useTranslations("auth.verify");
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
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : t("errorFallback"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-14">
      <Reveal>
        <Card tone="sage" className="space-y-5 shadow-brutal-xl sm:p-8">
          <div className="space-y-2">
            <Badge tone="gold">{t("badge")}</Badge>
            <h1 className="text-4xl text-ink sm:text-5xl">{t("title")}</h1>
            <p className="text-sm font-semibold text-ink/80">{t("subtitle")}</p>
          </div>

          {error && <ErrorBanner message={error} />}

          {verified ? (
            <div className="space-y-4">
              <Stamp label={t("stamp")} tone="avail" />
              <NoticeBanner data-testid="verify-success">{t("successNotice")}</NoticeBanner>
              <ButtonLink href="/onboarding" variant="forest" size="lg" className="w-full">
                {t("continueOnboarding")}
              </ButtonLink>
            </div>
          ) : (
            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label={t("tokenLabel")}>
                <Input
                  type="text"
                  dir="ltr"
                  required
                  data-testid="verify-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </FieldLabel>
              <Button
                type="submit"
                variant="gold"
                size="lg"
                disabled={busy}
                data-testid="verify-submit"
                className="w-full"
              >
                {busy ? t("submitting") : t("submit")}
              </Button>
            </form>
          )}
        </Card>
      </Reveal>
    </main>
  );
}

export default function VerifyEmailPage() {
  const t = useTranslations("auth.verify");
  return (
    <Suspense fallback={<LoadingState label={t("loading")} cards={1} />}>
      <VerifyEmailForm />
    </Suspense>
  );
}
