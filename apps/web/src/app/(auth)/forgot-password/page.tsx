"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("auth.forgot");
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
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : t("errorFallback"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-14">
      <Reveal>
        <Card tone="peach" className="space-y-5 shadow-brutal-xl sm:p-8">
          <div className="space-y-2">
            <Badge tone="ink">{t("badge")}</Badge>
            <h1 className="text-4xl text-ink sm:text-5xl">{t("title")}</h1>
            <p className="text-sm font-semibold text-ink/80">{t("subtitle")}</p>
          </div>

          {error && <ErrorBanner message={error} />}

          {done ? (
            <NoticeBanner data-testid="forgot-sent">{t("sentNotice")}</NoticeBanner>
          ) : (
            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label={t("emailLabel")}>
                <Input
                  type="email"
                  dir="ltr"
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
