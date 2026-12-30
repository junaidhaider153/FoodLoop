"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button, ButtonLink, FoodLoopLogo } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { apiClient } from "@/lib/api-client";

const LOCALE_COOKIE_NAME = "foodloop_locale";

function NavPill({
  href,
  label,
  testId,
  active,
}: {
  href: string;
  label: string;
  testId: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className={[
        "inline-flex items-center rounded-full border-2 border-ink px-3 py-1 text-xs font-extrabold transition-transform whitespace-nowrap",
        active
          ? "bg-forest text-cream shadow-brutal-sm"
          : "bg-cream text-ink hover:bg-peach",
      ].join(" ")}
    >
      {label}
    </Link>
  );
}

/**
 * Tactile neo-brutalist top bar:
 * - Flush & borderless on the public landing page `/` (matching the poster aesthetic).
 * - Preserves all `nav-*` `data-testid` links directly visible & clickable at 360px.
 * - Includes EN / اردو locale switcher updating cookie, `<html dir>`, and `PATCH /users/me`.
 */
export function AppNav() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("nav");
  const [switchingLocale, setSwitchingLocale] = useState(false);

  const isAdmin = user?.systemRole === "ADMIN" || user?.systemRole === "SUPER_ADMIN";
  const isCleanLandingNav = pathname === "/" && !user;
  const nextLocale: "en" | "ur" = locale === "ur" ? "en" : "ur";

  const handleLocaleToggle = async () => {
    setSwitchingLocale(true);
    try {
      document.cookie = `${LOCALE_COOKIE_NAME}=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = nextLocale;
      document.documentElement.dir = nextLocale === "ur" ? "rtl" : "ltr";

      if (user) {
        await apiClient.updateMe({ preferredLocale: nextLocale }).catch(() => undefined);
      }
      router.refresh();
    } finally {
      setSwitchingLocale(false);
    }
  };

  return (
    <header
      className={
        isCleanLandingNav
          ? "bg-cream"
          : "border-b-[2.5px] border-ink bg-cream"
      }
    >
      <div className="mx-auto max-w-[1240px] space-y-2.5 px-4 py-4 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/" data-testid="nav-home" className="no-underline" dir="ltr">
            <FoodLoopLogo size="md" />
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={switchingLocale}
              data-testid="locale-switcher"
              aria-label={locale === "ur" ? "Switch language to English" : "زبان اردو میں تبدیل کریں"}
              onClick={() => void handleLocaleToggle()}
              className="brutal-press-sm inline-flex items-center rounded-full border-2 border-ink bg-peach px-3 py-1 text-xs font-extrabold text-ink cursor-pointer whitespace-nowrap"
            >
              {locale === "ur" ? t("switchToEnglish") : t("switchToUrdu")}
            </button>
            <NavPill href="/help" label={t("help")} testId="nav-help" active={pathname === "/help"} />
            {loading ? (
              <span className="rounded-full border-2 border-ink bg-peach px-3 py-1 text-xs font-bold">
                {t("checking")}
              </span>
            ) : user ? (
              <>
                <span
                  data-testid="nav-user"
                  className="max-w-[165px] truncate rounded-full border-2 border-ink bg-sage px-3 py-1 text-xs font-extrabold text-ink sm:max-w-none"
                >
                  {user.fullName}
                </span>
                <Button
                  variant="cream"
                  size="sm"
                  data-testid="nav-logout"
                  onClick={() => void logout()}
                >
                  {t("logout")}
                </Button>
              </>
            ) : (
              <>
                <ButtonLink href="/login" variant="gold" size="sm" data-testid="nav-login">
                  {t("login")}
                </ButtonLink>
                <ButtonLink href="/register" variant="forest" size="sm" data-testid="nav-register">
                  {t("register")}
                </ButtonLink>
              </>
            )}
          </div>
        </div>

        {user && (
          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center gap-1.5 border-t-2 border-ink/15 pt-2"
          >
            <NavPill
              href="/onboarding"
              label={t("onboarding")}
              testId="nav-onboarding"
              active={pathname.startsWith("/onboarding")}
            />
            <NavPill
              href="/donor/listings"
              label={t("donorListings")}
              testId="nav-donor-listings"
              active={pathname.startsWith("/donor/listings")}
            />
            <NavPill
              href="/donor/requests"
              label={t("donorRequests")}
              testId="nav-donor-requests"
              active={pathname.startsWith("/donor/requests") || pathname.startsWith("/donor/handover")}
            />
            <NavPill
              href="/ngo/discover"
              label={t("discover")}
              testId="nav-ngo-discover"
              active={pathname.startsWith("/ngo/discover")}
            />
            <NavPill
              href="/ngo/reservations"
              label={t("ngoReservations")}
              testId="nav-ngo-reservations"
              active={pathname.startsWith("/ngo/reservations")}
            />
            <NavPill
              href="/notifications"
              label={t("notifications")}
              testId="nav-notifications"
              active={pathname.startsWith("/notifications")}
            />
            <NavPill
              href="/exports"
              label={t("exports")}
              testId="nav-exports"
              active={pathname.startsWith("/exports")}
            />
            {isAdmin && (
              <>
                <NavPill
                  href="/admin/organizations"
                  label={t("adminQueue")}
                  testId="nav-admin-queue"
                  active={pathname.startsWith("/admin/organizations")}
                />
                <NavPill
                  href="/admin/disputes"
                  label={t("adminDisputes")}
                  testId="nav-admin-disputes"
                  active={pathname.startsWith("/admin/disputes")}
                />
              </>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}
