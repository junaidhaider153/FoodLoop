"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
      showToast(`Signed in as ${user.fullName}`);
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
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Login failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.05fr_1fr]">
        <Reveal className="hidden lg:block">
          <Card tone="forest" className="space-y-6 p-8 shadow-brutal-xl">
            <Badge tone="gold">Punjab Rescue Network</Badge>
            <h2 className="text-6xl text-cream">Back on the loop.</h2>
            <p className="text-base font-semibold text-cream/90">
              Sign in to publish surplus food in under a minute, discover nearby donations, or
              complete delegated QR + 6-digit PIN handovers.
            </p>
            <div className="grid gap-3 pt-2">
              <div className="rounded-[16px] border-2 border-ink bg-sage px-4 py-3 text-sm font-extrabold text-ink">
                Row-locked partial &amp; full reservations
              </div>
              <div className="rounded-[16px] border-2 border-ink bg-gold px-4 py-3 text-sm font-extrabold text-ink">
                ~400m fuzzed discovery until donor accepts
              </div>
              <div className="rounded-[16px] border-2 border-ink bg-peach px-4 py-3 text-sm font-extrabold text-ink">
                Completed-only PFA Schedule I/II exports
              </div>
            </div>
          </Card>
        </Reveal>

        <Reveal delayMs={80}>
          <Card tone="cream" className="space-y-5 shadow-brutal-xl sm:p-8">
            <div className="space-y-2">
              <Badge tone="sage">Account Access</Badge>
              <h1 className="text-4xl text-ink sm:text-5xl">Sign in to FoodLoop</h1>
              <p className="text-sm font-semibold text-ink/75">
                Access your Food Donor, Recipient NGO, or Admin workspace.
              </p>
            </div>

            {error && <ErrorBanner message={error} />}

            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FieldLabel label="Email">
                <Input
                  type="email"
                  required
                  autoComplete="email"
                  data-testid="login-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@organization.pk"
                />
              </FieldLabel>

              <FieldLabel label="Password">
                <Input
                  type="password"
                  required
                  autoComplete="current-password"
                  data-testid="login-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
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
                {busy ? "Signing in..." : "Sign in"}
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink/15 pt-4 text-xs font-bold">
              <Link href="/register" className="underline hover:text-forest">
                Create account
              </Link>
              <Link href="/forgot-password" className="underline hover:text-forest">
                Forgot password?
              </Link>
            </div>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
