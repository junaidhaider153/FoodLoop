"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";

/**
 * Barebones semantic navigation shell so every Phase 1–2 workflow is reachable
 * without imposing visual styling before final design integration.
 */
export function AppNav() {
  const { user, loading, logout } = useAuth();

  return (
    <header className="border-b p-3">
      <nav className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/" data-testid="nav-home">FoodLoop</Link>
          {user && <Link href="/onboarding" data-testid="nav-onboarding">Onboarding</Link>}
          {user && <Link href="/donor/listings" data-testid="nav-donor-listings">Donor Listings</Link>}
          {user && <Link href="/donor/requests" data-testid="nav-donor-requests">Donor Requests</Link>}
          {user && <Link href="/ngo/discover" data-testid="nav-ngo-discover">Discover</Link>}
          {user && <Link href="/ngo/reservations" data-testid="nav-ngo-reservations">NGO Reservations</Link>}
          {user && <Link href="/notifications" data-testid="nav-notifications">Notifications</Link>}
          {user && <Link href="/exports" data-testid="nav-exports">Reports &amp; Impact</Link>}
          {(user?.systemRole === "ADMIN" || user?.systemRole === "SUPER_ADMIN") && (
            <>
              <Link href="/admin/organizations" data-testid="nav-admin-queue">Admin Queue</Link>
              <Link href="/admin/disputes" data-testid="nav-admin-disputes">Admin Disputes</Link>
            </>
          )}
        </div>
        <div className="flex items-center gap-3">
          {loading ? (
            <span>Loading...</span>
          ) : user ? (
            <>
              <span data-testid="nav-user">
                {user.fullName} ({user.systemRole})
              </span>
              <button
                type="button"
                data-testid="nav-logout"
                onClick={() => void logout()}
                className="underline"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link href="/login" data-testid="nav-login">Login</Link>
              <Link href="/register" data-testid="nav-register">Register</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
