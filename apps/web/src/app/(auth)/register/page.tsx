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
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";

export default function RegisterPage() {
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
      showToast("Account created! Complete organization onboarding next.");
      router.push("/onboarding");
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Registration failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-8 sm:py-12">
      <Card tone="sage" className="space-y-5">
        <div className="space-y-2">
          <Badge tone="gold">Step 1 of 2</Badge>
          <h1 className="text-4xl text-ink sm:text-5xl">Create coordinator account</h1>
          <p className="text-sm font-semibold text-ink/80">
            After registration, you&apos;ll onboard your Food Donor branch or Recipient NGO for
            admin verification.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}

        <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
          <FieldLabel label="Full Name">
            <Input
              type="text"
              required
              minLength={2}
              autoComplete="name"
              data-testid="register-fullname"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Bilal Ahmed"
            />
          </FieldLabel>

          <FieldLabel label="Email">
            <Input
              type="email"
              required
              autoComplete="email"
              data-testid="register-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="coordinator@organization.pk"
            />
          </FieldLabel>

          <FieldLabel label="Phone" hint="Optional">
            <Input
              type="tel"
              autoComplete="tel"
              data-testid="register-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+923001234567"
            />
          </FieldLabel>

          <FieldLabel label="Password" hint="Minimum 10 characters">
            <Input
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              data-testid="register-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Use a strong passphrase"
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
            {busy ? "Creating account..." : "Create account"}
          </Button>
        </form>

        <p className="border-t-2 border-ink/15 pt-4 text-xs font-bold">
          Already have an account?{" "}
          <Link href="/login" className="underline hover:text-forest">
            Sign in
          </Link>
        </p>
      </Card>
    </main>
  );
}
