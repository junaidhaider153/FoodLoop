"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, ButtonLink, FoodLoopLogo } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";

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
 */
export function AppNav() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname() ?? "/";
  const isAdmin = user?.systemRole === "ADMIN" || user?.systemRole === "SUPER_ADMIN";
  const isCleanLandingNav = pathname === "/" && !user;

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
          <Link href="/" data-testid="nav-home" className="no-underline">
            <FoodLoopLogo size="md" />
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <NavPill href="/help" label="Help" testId="nav-help" active={pathname === "/help"} />
            {loading ? (
              <span className="rounded-full border-2 border-ink bg-peach px-3 py-1 text-xs font-bold">
                Checking...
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
                  Logout
                </Button>
              </>
            ) : (
              <>
                <ButtonLink href="/login" variant="gold" size="sm" data-testid="nav-login">
                  Login
                </ButtonLink>
                <ButtonLink href="/register" variant="forest" size="sm" data-testid="nav-register">
                  Register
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
              label="Onboarding"
              testId="nav-onboarding"
              active={pathname.startsWith("/onboarding")}
            />
            <NavPill
              href="/donor/listings"
              label="Donor Listings"
              testId="nav-donor-listings"
              active={pathname.startsWith("/donor/listings")}
            />
            <NavPill
              href="/donor/requests"
              label="Donor Requests"
              testId="nav-donor-requests"
              active={pathname.startsWith("/donor/requests") || pathname.startsWith("/donor/handover")}
            />
            <NavPill
              href="/ngo/discover"
              label="Discover"
              testId="nav-ngo-discover"
              active={pathname.startsWith("/ngo/discover")}
            />
            <NavPill
              href="/ngo/reservations"
              label="NGO Reservations"
              testId="nav-ngo-reservations"
              active={pathname.startsWith("/ngo/reservations")}
            />
            <NavPill
              href="/notifications"
              label="Notifications"
              testId="nav-notifications"
              active={pathname.startsWith("/notifications")}
            />
            <NavPill
              href="/exports"
              label="Reports & Impact"
              testId="nav-exports"
              active={pathname.startsWith("/exports")}
            />
            {isAdmin && (
              <>
                <NavPill
                  href="/admin/organizations"
                  label="Admin Queue"
                  testId="nav-admin-queue"
                  active={pathname.startsWith("/admin/organizations")}
                />
                <NavPill
                  href="/admin/disputes"
                  label="Admin Disputes"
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
