"use client";

import { useTranslations } from "next-intl";
import type { HTMLAttributes, ReactNode } from "react";

export type BadgeTone =
  | "avail"
  | "res"
  | "urgent"
  | "soon"
  | "gold"
  | "orange"
  | "sage"
  | "peach"
  | "forest"
  | "ink"
  | "cream";

const BADGE_STYLES: Record<BadgeTone, string> = {
  avail: "bg-avail text-cream",
  res: "bg-res text-cream",
  urgent: "bg-urgent text-cream",
  soon: "bg-soon text-ink",
  gold: "bg-gold text-ink",
  orange: "bg-orange text-ink",
  sage: "bg-sage text-ink",
  peach: "bg-peach text-ink",
  forest: "bg-forest text-cream",
  ink: "bg-ink text-cream",
  cream: "bg-cream text-ink",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children: ReactNode;
}

export function Badge({ tone = "cream", className = "", children, ...rest }: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 rounded-full border-2 border-ink px-3 py-0.5 text-xs font-extrabold tracking-wide uppercase",
        BADGE_STYLES[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </span>
  );
}

const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  PUBLISHED: "avail",
  APPROVED: "avail",
  COMPLETED: "avail",
  ACCEPTED: "res",
  READY_FOR_PICKUP: "gold",
  REQUESTED: "soon",
  UNDER_REVIEW: "soon",
  PENDING_SUBMISSION: "peach",
  DRAFT: "peach",
  DISPUTED: "urgent",
  REJECTED: "urgent",
  SUSPENDED: "urgent",
  CANCELLED: "ink",
  DECLINED: "ink",
  EXPIRED: "ink",
  WITHDRAWN: "ink",
  ARCHIVED: "ink",
  SUBMITTED: "soon",
  PURGED: "ink",
};

const KNOWN_STATUS_KEYS = new Set(Object.keys(STATUS_TONE_MAP));

export function StatusChip({
  status,
  className = "",
  "data-testid": testId,
}: {
  status: string;
  className?: string;
  "data-testid"?: string;
}) {
  const t = useTranslations("status");
  const tone = STATUS_TONE_MAP[status] ?? "cream";
  const label = KNOWN_STATUS_KEYS.has(status) ? t(status) : status;
  return (
    <Badge tone={tone} data-testid={testId} className={className}>
      {label}
    </Badge>
  );
}
