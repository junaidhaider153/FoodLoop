"use client";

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
 * Tactile neo-brutalist modal / bottom-sheet drawer for mobile-first actions
 * (e.g., retry-safe reservation sheet or confirmation dialogs).
 */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  "data-testid": testId,
}: DrawerProps) {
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 p-3 sm:items-center"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[28px] border-[2.5px] border-ink bg-cream p-5 shadow-brutal-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl leading-none text-ink">{title}</h2>
            {subtitle && <p className="mt-1 text-xs font-semibold text-ink/75">{subtitle}</p>}
          </div>
          <Button variant="cream" size="sm" onClick={onClose} data-testid="drawer-close">
            Close
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
