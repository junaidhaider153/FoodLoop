"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ErrorState } from "@/components/ui";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("feedback");

  useEffect(() => {
    console.error("[FoodLoop route error]", error.digest ?? error.message);
  }, [error]);

  return (
    <ErrorState
      title={t("errorTitleDefault")}
      message={error.message || t("errorMessageFallback")}
      onRetry={reset}
      backHref="/"
      backLabel={t("backToHome")}
    />
  );
}
