"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "./Button";
import { Card, type CardTone } from "./Card";
import { FoodLoopLogo } from "./FoodLoopLogo";

const SKELETON_TONES: CardTone[] = ["cream", "sage", "peach"];

export function SkeletonCard({
  lines = 3,
  tone = "cream",
}: {
  lines?: number;
  tone?: CardTone;
}) {
  return (
    <Card tone={tone} elevated={false} className="space-y-3 animate-pulse">
      <div className="flex items-center justify-between gap-2">
        <div className="h-5 w-24 rounded-full border-2 border-ink/25 bg-ink/10" />
        <div className="h-5 w-20 rounded-full border-2 border-ink/25 bg-ink/10" />
      </div>
      <div className="h-7 w-3/4 rounded-[10px] bg-ink/15" />
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="h-3.5 rounded-full bg-ink/10"
          style={{ width: idx === lines - 1 ? "58%" : "100%" }}
        />
      ))}
    </Card>
  );
}

export function LoadingState({
  label,
  cards = 3,
}: {
  label?: string;
  cards?: number;
}) {
  const t = useTranslations("feedback");
  const resolvedLabel = label ?? t("loadingDefault");

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:py-12">
      <Card tone="gold" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div dir="ltr">
            <FoodLoopLogo size="lg" />
          </div>
          <span className="rounded-full border-2 border-ink bg-cream px-3 py-1 text-xs font-extrabold uppercase">
            {t("syncingLiveStock")}
          </span>
        </div>
        <h1 className="text-4xl text-ink sm:text-5xl">{resolvedLabel}</h1>
        <div className="relative h-3.5 w-full overflow-hidden rounded-full border-2 border-ink bg-cream">
          <div className="h-full w-2/5 rounded-full bg-forest animate-fl-bar-slide" />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cards }).map((_, idx) => (
          <SkeletonCard key={idx} tone={SKELETON_TONES[idx % SKELETON_TONES.length]} />
        ))}
      </div>
    </main>
  );
}

export function ErrorBanner({
  message,
  "data-testid": testId,
}: {
  message: string;
  "data-testid"?: string;
}) {
  return (
    <div
      role="alert"
      data-testid={testId}
      className="rounded-[18px] border-[2.5px] border-ink bg-urgent px-4 py-3 text-sm font-bold text-cream shadow-brutal-sm"
    >
      {message}
    </div>
  );
}

export function NoticeBanner({
  children,
  "data-testid": testId,
}: {
  children: ReactNode;
  "data-testid"?: string;
}) {
  return (
    <div
      role="status"
      data-testid={testId}
      className="rounded-[18px] border-[2.5px] border-ink bg-sage px-4 py-3 text-sm font-bold text-ink shadow-brutal-sm"
    >
      {children}
    </div>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
  backHref = "/",
  backLabel,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  backHref?: string;
  backLabel?: string;
}) {
  const t = useTranslations("feedback");
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <div className="relative">
        <span
          aria-hidden="true"
          className="absolute end-0 -top-4 z-10 rotate-6 rounded-full border-[2.5px] border-ink bg-urgent px-4 py-1 font-display-heading text-base text-cream shadow-brutal-sm"
        >
          {t("somethingBroke")}
        </span>
        <Card tone="orange" className="space-y-4 pt-8 shadow-brutal-xl">
          <h1 className="text-5xl text-ink sm:text-6xl">{title ?? t("errorTitleDefault")}</h1>
          <p className="rounded-[16px] border-2 border-ink bg-cream p-3 text-sm font-bold text-ink">
            {message}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            {onRetry && (
              <Button variant="gold" size="lg" onClick={onRetry}>
                {t("tryAgain")}
              </Button>
            )}
            <ButtonLink href={backHref} variant="cream" size="lg">
              {backLabel ?? t("backToHome")}
            </ButtonLink>
          </div>
        </Card>
      </div>
    </main>
  );
}

export function EmptyState({
  title,
  description,
  action,
  "data-testid": testId,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  "data-testid"?: string;
}) {
  return (
    <Card
      tone="peach"
      elevated={false}
      data-testid={testId}
      className="space-y-3 py-10 text-center"
    >
      <h2 className="text-4xl text-ink">{title}</h2>
      <p className="mx-auto max-w-md text-sm font-semibold text-ink/80">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </Card>
  );
}

export function AuthRequiredState({ message }: { message?: string }) {
  const t = useTranslations("feedback");
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <Card tone="sage" className="space-y-4 text-center shadow-brutal-xl">
        <span className="inline-block rounded-full border-2 border-ink bg-gold px-3.5 py-0.5 text-xs font-extrabold uppercase">
          {t("verifiedAccess")}
        </span>
        <h1 className="text-5xl text-ink">{t("signInRequired")}</h1>
        <p className="text-sm font-semibold text-ink/85">
          {message ?? t("signInDefaultMessage")}
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-1">
          <ButtonLink href="/login" variant="gold" size="lg">
            {t("signIn")}
          </ButtonLink>
          <ButtonLink href="/register" variant="forest" size="lg">
            {t("createAccount")}
          </ButtonLink>
        </div>
      </Card>
    </main>
  );
}
