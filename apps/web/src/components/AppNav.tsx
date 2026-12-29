"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";

/**
 * Barebones semantic navigation shell so every Phase 1 workflow is reachable
 * without imposing visual styling before final design integration.
 */
export function AppNav() {
  const { user, loading, logout } = useAuth();

  return (
    <header className="border-b p-3">
      <nav className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/">FoodLoop</Link>
          {user && <Link href="/onboarding">Onboarding</Link>}
          {user && <Link href="/donor/listings">Donor Listings</Link>}
          {user && <Link href="/donor/requests">Donor Requests</Link>}
          {user && <Link href="/ngo/reservations">NGO Reservations</Link>}
          {(user?.systemRole === "ADMIN" || user?.systemRole === "SUPER_ADMIN") && (
            <Link href="/admin/organizations">Admin Queue</Link>
          )}
        </div>
        <div className="flex items-center gap-3">
          {loading ? (
            <span>Loading...</span>
          ) : user ? (
            <>
              <span>
                {user.fullName} ({user.systemRole})
              </span>
              <button type="button" onClick={() => void logout()} className="underline">
                Logout
              </button>
            </>
          ) : (
            <>
              <Link href="/login">Login</Link>
              <Link href="/register">Register</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
