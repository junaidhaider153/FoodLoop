"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

export interface CountdownPillProps {
  targetIso: string;
  prefix?: string;
  expiredLabel?: string;
  className?: string;
  "data-testid"?: string;
}

interface TickState {
  label: string;
  urgency: "normal" | "amber" | "red";
}

function computeTick(
  targetMs: number,
  nowMs: number,
  expiredLabel: string,
  formatHoursMins: (hours: number, mins: number) => string,
  formatMinsSecs: (mins: number, secs: string) => string
): TickState {
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) {
    return { label: expiredLabel, urgency: "red" };
  }
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const label =
    hours > 0
      ? formatHoursMins(hours, mins)
      : formatMinsSecs(mins, String(secs).padStart(2, "0"));

  if (diffSec < 900) return { label, urgency: "red" };
  if (diffSec < 3600) return { label, urgency: "amber" };
  return { label, urgency: "normal" };
}

/**
 * Hydration-safe live ticking countdown pill with localized labels.
 */
export function CountdownPill({
  targetIso,
  prefix,
  expiredLabel,
  className = "",
  "data-testid": testId,
}: CountdownPillProps) {
  const t = useTranslations("feedback");
  const resolvedExpired = expiredLabel ?? t("expired");
  const [tick, setTick] = useState<TickState | null>(null);

  useEffect(() => {
    const targetMs = Date.parse(targetIso);
    if (Number.isNaN(targetMs)) return;

    const update = () =>
      setTick(
        computeTick(
          targetMs,
          Date.now(),
          resolvedExpired,
          (hours, mins) => t("hoursMinsLeft", { hours, mins }),
          (mins, secs) => t("minsSecsLeft", { mins, secs })
        )
      );
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [targetIso, resolvedExpired, t]);

  const urgencyStyles =
    tick?.urgency === "red"
      ? "bg-urgent text-cream animate-fl-urgent"
      : tick?.urgency === "amber"
        ? "bg-soon text-ink"
        : "bg-cream text-ink";

  return (
    <span
      data-testid={testId}
      className={[
        "inline-flex items-center gap-1 rounded-full border-2 border-ink px-3 py-0.5 text-xs font-extrabold whitespace-nowrap",
        urgencyStyles,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {prefix ? `${prefix} ` : ""}
      {tick ? tick.label : t("calculating")}
    </span>
  );
}
