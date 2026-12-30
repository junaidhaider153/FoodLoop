import type { ReactNode } from "react";
import { Button, ButtonLink } from "./Button";
import { Card } from "./Card";

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <Card tone="cream" elevated={false} className="space-y-3 animate-pulse">
      <div className="h-6 w-2/3 rounded-full bg-peach border border-ink/20" />
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="h-4 rounded-full bg-peach/80"
          style={{ width: idx === lines - 1 ? "55%" : "100%" }}
        />
      ))}
    </Card>
  );
}

export function LoadingState({
  label = "Loading FoodLoop...",
  cards = 2,
}: {
  label?: string;
  cards?: number;
}) {
  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
      <div className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-gold px-4 py-1 text-xs font-extrabold uppercase">
        <span className="inline-block h-3.5 w-3.5 rounded-full border-[3px] border-forest border-r-orange animate-fl-spin" />
        <span>{label}</span>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: cards }).map((_, idx) => (
          <SkeletonCard key={idx} />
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
  title = "Something went off the loop",
  message,
  onRetry,
  backHref = "/",
  backLabel = "Back to home",
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Card tone="peach" className="space-y-4">
        <span className="inline-block rounded-full border-2 border-ink bg-urgent px-3 py-0.5 text-xs font-extrabold uppercase text-cream">
          Error
        </span>
        <h1 className="text-4xl text-ink sm:text-5xl">{title}</h1>
        <p className="text-sm font-semibold text-ink/85">{message}</p>
        <div className="flex flex-wrap gap-3 pt-1">
          {onRetry && (
            <Button variant="gold" onClick={onRetry}>
              Try again
            </Button>
          )}
          <ButtonLink href={backHref} variant="cream">
            {backLabel}
          </ButtonLink>
        </div>
      </Card>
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
    <Card tone="peach" elevated={false} data-testid={testId} className="space-y-3 text-center py-8">
      <h2 className="text-3xl text-ink">{title}</h2>
      <p className="mx-auto max-w-md text-sm font-semibold text-ink/80">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </Card>
  );
}

export function AuthRequiredState({ message = "Please sign in to access this workspace." }: { message?: string }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <Card tone="sage" className="space-y-4 text-center">
        <h1 className="text-4xl text-ink">Sign in required</h1>
        <p className="text-sm font-semibold text-ink/85">{message}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink href="/login" variant="gold">
            Sign in
          </ButtonLink>
          <ButtonLink href="/register" variant="forest">
            Create account
          </ButtonLink>
        </div>
      </Card>
    </main>
  );
}
