"use client";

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

function computeTick(targetMs: number, nowMs: number, expiredLabel: string): TickState {
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) {
    return { label: expiredLabel, urgency: "red" };
  }
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const label =
    hours > 0
      ? `${hours}h ${mins}m left`
      : `${mins}m ${String(secs).padStart(2, "0")}s left`;

  if (diffSec < 900) return { label, urgency: "red" };
  if (diffSec < 3600) return { label, urgency: "amber" };
  return { label, urgency: "normal" };
}

/**
 * Hydration-safe live ticking countdown pill:
 * - SSR & first client paint render a deterministic neutral label (no Date.now() mismatch).
 * - useEffect starts the 1-second client ticker and applies amber (<60m) / pulsing red (<15m).
 */
export function CountdownPill({
  targetIso,
  prefix,
  expiredLabel = "Expired",
  className = "",
  "data-testid": testId,
}: CountdownPillProps) {
  const [tick, setTick] = useState<TickState | null>(null);

  useEffect(() => {
    const targetMs = Date.parse(targetIso);
    if (Number.isNaN(targetMs)) return;

    const update = () => setTick(computeTick(targetMs, Date.now(), expiredLabel));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [targetIso, expiredLabel]);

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
      {tick ? tick.label : "Calculating..."}
    </span>
  );
}
