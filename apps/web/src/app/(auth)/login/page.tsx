"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  Reveal,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";

export default function LoginPage() {
  const t = useTranslations("auth.login");
  const router = useRouter();
  const { login } = useAuth();
  const { showToast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(email, password);
      showToast(t("toastSignedIn", { name: user.fullName }));
      if (user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN") {
        router.push("/admin/organizations");
      } else if (user.memberships.length === 0) {
        router.push("/onboarding");
      } else if (user.memberships[0]?.organizationType === "FOOD_DONOR") {
        router.push("/donor/listings");
      } else {
        router.push("/ngo/discover");
      }
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : t("errorFallback"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.05fr_1fr]">
        <Reveal className="hidden lg:block">
          <Card tone="forest" className="space-y-6 p-8 shadow-brutal-xl">
            <Badge tone="gold">{t("networkBadge")}</Badge>
            <h2 className="text-6xl text-cream">{t("sideTitle")}</h2>
            <p className="text-base font-semibold text-cream/90">{t("sideBody")}</p>
            <div className="grid gap-3 pt-2">
              <div className="rounded-[16px] border-2 border-ink bg-sage px-4 py-3 text-sm font-extrabold text-ink">
                {t("bullet1")}
              </div>
              <div className="rounded-[16px] border-2 border-ink bg-gold px-4 py-3 text-sm font-extrabold text-ink">
                {t("bullet2")}
              </div>
              <div className="rounded-[16px] border-2 border-ink bg-peach px-4 py-3 text-sm font-extrabold text-ink">
                {t("bullet3")}
              </div>
            </div>
          </Card>
        </Reveal>

        <Reveal delayMs={80}>
          <Card tone="cream" className="space-y-5 shadow-brutal-xl sm:p-8">
            <div className="space-y-2">
              <Badge tone="sage">{t("accessBadge")}</Badge>
              <h1 className="text-4xl text-ink sm:text-5xl">{t("title")}</h1>
              <p className="text-sm font-semibold text-ink/75">{t("subtitle")}</p>
            </div>

            {error && <ErrorBanner message={error} />}

            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label={t("emailLabel")}>
                <Input
                  type="email"
                  dir="ltr"
                  required
                  autoComplete="email"
                  data-testid="login-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@organization.pk"
                />
              </FieldLabel>

              <FieldLabel label={t("passwordLabel")}>
                <Input
                  type="password"
                  dir="ltr"
                  required
                  autoComplete="current-password"
                  data-testid="login-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("passwordPlaceholder")}
                />
              </FieldLabel>

              <Button
                type="submit"
                variant="gold"
                size="lg"
                disabled={busy}
                data-testid="login-submit"
                className="w-full"
              >
                {busy ? t("submitting") : t("submit")}
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink/15 pt-4 text-xs font-bold">
              <Link href="/register" className="underline hover:text-forest">
                {t("createAccount")}
              </Link>
              <Link href="/forgot-password" className="underline hover:text-forest">
                {t("forgotPassword")}
              </Link>
            </div>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
