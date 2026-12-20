import React, { useState } from "react";
import { Loader2, LogIn } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { apiFetch, type User } from "../lib/api";
import { useAuth } from "../lib/auth";

export function Login() {
  const [searchParams] = useSearchParams();
  const roleHint = searchParams.get("role")?.toUpperCase();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      login(res.token, res.user);
      toast.success(`Welcome back, ${res.user.name}!`);
      navigate(res.user.role === "DONOR" ? "/donor" : "/ngo");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("password123");
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="fl-box p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          {roleHint === "DONOR" || roleHint === "NGO" ? (
            <span className="fl-chip bg-fl-gold text-fl-ink">
              {roleHint === "DONOR" ? "Donor sign in" : "NGO sign in"}
            </span>
          ) : null}
          <h1 className="fl-heading text-4xl sm:text-5xl text-[var(--text-main)]">
            Log in
          </h1>
          <p className="text-sm font-medium text-[var(--text-muted)]">
            Sign in as a donor or NGO to rescue surplus food before the clock
            runs out.
          </p>
        </div>

        <form onSubmit={submitLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="fl-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="fl-input text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="fl-btn fl-btn-forest w-full text-base"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            Log in
          </button>
        </form>

        <div className="pt-4 border-t-2 border-[var(--border-ink)]/20 space-y-2.5">
          <div className="text-xs font-extrabold text-[var(--text-muted)] uppercase tracking-wider">
            Quick Demo Accounts (password123)
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => fillDemo("bakery@demo.com")}
              className={`text-xs py-2.5 px-3 rounded-2xl border-2 border-[var(--border-ink)] text-left transition-all hover:translate-x-[1px] hover:translate-y-[1px] ${
                roleHint === "DONOR"
                  ? "bg-fl-orange text-fl-ink shadow-fl-sm"
                  : "bg-[var(--surface-sage)] text-[var(--text-main)]"
              }`}
            >
              <div className="font-extrabold">Sunrise Bakery</div>
              <div className="opacity-80 font-bold">DONOR</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo("hope@demo.com")}
              className={`text-xs py-2.5 px-3 rounded-2xl border-2 border-[var(--border-ink)] text-left transition-all hover:translate-x-[1px] hover:translate-y-[1px] ${
                roleHint === "NGO"
                  ? "bg-fl-gold text-fl-ink shadow-fl-sm"
                  : "bg-[var(--surface-sage)] text-[var(--text-main)]"
              }`}
            >
              <div className="font-extrabold">Hope NGO</div>
              <div className="opacity-80 font-bold">NGO</div>
            </button>
          </div>
        </div>

        <p className="text-center text-sm font-medium text-[var(--text-muted)]">
          Don&apos;t have an account?{" "}
          <Link
            to={
              roleHint === "DONOR" || roleHint === "NGO"
                ? `/register?role=${roleHint}`
                : "/register"
            }
            className="text-fl-forest dark:text-fl-gold font-extrabold underline"
          >
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
