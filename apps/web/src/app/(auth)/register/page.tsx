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

export default function RegisterPage() {
  const t = useTranslations("auth.register");
  const router = useRouter();
  const { register } = useAuth();
  const { showToast } = useToast();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({
        fullName,
        email,
        password,
        phone: phone.trim() || undefined,
      });
      showToast(t("toastCreated"));
      router.push("/onboarding");
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : t("errorFallback"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1fr_1.05fr]">
        <Reveal className="hidden lg:block">
          <Card tone="orange" className="space-y-5 p-8 shadow-brutal-xl">
            <Badge tone="ink">{t("sideBadge")}</Badge>
            <h2 className="text-6xl text-ink">{t("sideTitle")}</h2>
            <p className="text-base font-semibold text-ink/90">{t("sideBody")}</p>
            <ol className="space-y-2.5 text-sm font-extrabold text-ink">
              <li className="rounded-[14px] border-2 border-ink bg-cream px-3.5 py-2.5">
                {t("step1")}
              </li>
              <li className="rounded-[14px] border-2 border-ink bg-gold px-3.5 py-2.5">
                {t("step2")}
              </li>
              <li className="rounded-[14px] border-2 border-ink bg-sage px-3.5 py-2.5">
                {t("step3")}
              </li>
            </ol>
          </Card>
        </Reveal>

        <Reveal delayMs={80}>
          <Card tone="sage" className="space-y-5 shadow-brutal-xl sm:p-8">
            <div className="space-y-2">
              <Badge tone="gold">{t("formBadge")}</Badge>
              <h1 className="text-4xl text-ink sm:text-5xl">{t("title")}</h1>
              <p className="text-sm font-semibold text-ink/80">{t("subtitle")}</p>
            </div>

            {error && <ErrorBanner message={error} />}

            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label={t("fullNameLabel")}>
                <Input
                  type="text"
                  required
                  minLength={2}
                  autoComplete="name"
                  data-testid="register-fullname"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t("fullNamePlaceholder")}
                />
              </FieldLabel>

              <FieldLabel label={t("emailLabel")}>
                <Input
                  type="email"
                  dir="ltr"
                  required
                  autoComplete="email"
                  data-testid="register-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="coordinator@organization.pk"
                />
              </FieldLabel>

              <FieldLabel label={t("phoneLabel")} hint={t("optionalHint")}>
                <Input
                  type="tel"
                  dir="ltr"
                  autoComplete="tel"
                  data-testid="register-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+923001234567"
                />
              </FieldLabel>

              <FieldLabel label={t("passwordLabel")} hint={t("passwordHint")}>
                <Input
                  type="password"
                  dir="ltr"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  data-testid="register-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("passwordPlaceholder")}
                />
              </FieldLabel>

              <Button
                type="submit"
                variant="forest"
                size="lg"
                disabled={busy}
                data-testid="register-submit"
                className="w-full"
              >
                {busy ? t("submitting") : t("submit")}
              </Button>
            </form>

            <p className="border-t-2 border-ink/15 pt-4 text-xs font-bold">
              {t("alreadyHaveAccount")}{" "}
              <Link href="/login" className="underline hover:text-forest">
                {t("signIn")}
              </Link>
            </p>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
