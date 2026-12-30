"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[FoodLoop route error]", error.digest ?? error.message);
  }, [error]);

  return (
    <ErrorState
      title="Something broke in this view"
      message={
        error.message ||
        "An unexpected error interrupted this screen. Your reservations and inventory remain safely stored in PostgreSQL."
      }
      onRetry={reset}
      backHref="/"
      backLabel="Back to home"
    />
  );
}
