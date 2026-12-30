"use client";

import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { Button } from "./Button";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  "data-testid"?: string;
}

/**
 * Tactile neo-brutalist modal / bottom-sheet drawer with smooth backdrop fade & slide-in.
 */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  "data-testid": testId,
}: DrawerProps) {
  const t = useTranslations("feedback");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-3 animate-fl-backdrop-in sm:items-center"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[28px] border-[2.5px] border-ink bg-cream p-5 shadow-brutal-xl animate-fl-drawer-in">
        <div className="mb-4 flex items-start justify-between gap-3 border-b-2 border-ink/15 pb-3">
          <div>
            <h2 className="text-3xl leading-none text-ink">{title}</h2>
            {subtitle && <p className="mt-1 text-xs font-bold text-ink/75">{subtitle}</p>}
          </div>
          <Button
            variant="cream"
            size="sm"
            aria-label={t("closeDialogAria")}
            onClick={onClose}
            data-testid="drawer-close"
          >
            {t("close")}
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
