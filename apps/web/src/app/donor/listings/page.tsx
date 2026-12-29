"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useDonorListings } from "@/hooks/use-donor-listings";

export default function DonorListingsPage() {
  const { user, loading: authLoading } = useAuth();
  const dl = useDonorListings();
  const [withdrawReasons, setWithdrawReasons] = useState<Record<string, string>>({});

  if (authLoading || dl.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">My Listings ({dl.listings.length})</h1>
        <Link href="/donor/listings/new" data-testid="new-listing-link" className="border px-3 py-1">
          + New Surplus Listing
        </Link>
      </header>

      {dl.error && <p role="alert" className="border p-2">{dl.error}</p>}
      {dl.notice && <p role="status" className="border p-2">{dl.notice}</p>}

      {dl.listings.length === 0 ? (
        <p>No listings yet. Create your first surplus donation listing.</p>
      ) : (
        <section className="space-y-3">
          {dl.listings.map((item) => (
            <article key={item.id} data-testid={`donor-listing-${item.id}`} className="space-y-2 border p-3">
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{item.title}</h2>
                <span data-testid={`donor-listing-status-${item.id}`} className="text-xs">{item.status}</span>
              </header>
              <p className="text-xs">
                Category: {item.categoryId} · Available: {item.availableQuantity} / {item.totalQuantity}{" "}
                {item.quantityUnit} (Committed: {item.committedQuantity})
              </p>
              <p className="text-xs">
                Pickup deadline: {new Date(item.collectionDeadline).toLocaleString()} · Safety expiry:{" "}
                {new Date(item.foodExpiryAt).toLocaleString()}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {item.status === "DRAFT" && (
                  <button
                    type="button"
                    disabled={dl.busy}
                    onClick={() => void dl.publishDraft(item.id)}
                    className="border px-2 py-1 text-xs"
                  >
                    Publish
                  </button>
                )}
                {item.status === "PUBLISHED" && (
                  <>
                    <input
                      type="text"
                      placeholder="Withdraw reason (min 5 chars)"
                      value={withdrawReasons[item.id] ?? ""}
                      onChange={(e) =>
                        setWithdrawReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="border p-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={dl.busy}
                      onClick={() =>
                        void dl.withdrawListing(item.id, withdrawReasons[item.id] ?? "")
                      }
                      className="border px-2 py-1 text-xs"
                    >
                      Withdraw
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
