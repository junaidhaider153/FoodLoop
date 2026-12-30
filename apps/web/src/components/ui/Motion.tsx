"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Hydration-safe scroll-triggered reveal wrapper.
 * Renders cleanly on SSR, gently lifts into place on scroll intersection,
 * and respects `prefers-reduced-motion: reduce`.
 */
export function Reveal({
  children,
  delayMs = 0,
  className = "",
}: {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      // Already in viewport -> trigger micro-entrance cleanly without hiding
      setShown(true);
      return;
    }

    setShown(false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShown(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
    );
    observer.observe(el);

    // Safety fallback so nothing ever stays hidden
    const fallback = window.setTimeout(() => setShown(true), 1200);
    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: shown ? `${delayMs}ms` : "0ms" }}
      className={[
        "transition-all duration-500 ease-out will-change-transform",
        shown ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}

/**
 * Hydration-safe scroll-triggered number roll (`0 -> target`).
 * SSR renders the final formatted number directly; on client intersection it rolls smoothly
 * from 0 up to `target` (or stamp-settles when `target === 0`).
 */
export function CountUp({
  target,
  suffix = "",
  prefix = "",
  decimals = 0,
  durationMs = 850,
  className = "",
  "data-testid": testId,
}: {
  target: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  durationMs?: number;
  className?: string;
  "data-testid"?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const hasAnimatedRef = useRef(false);
  const [display, setDisplay] = useState<number>(target);
  const [stamped, setStamped] = useState(false);

  useEffect(() => {
    setDisplay(target);
  }, [target]);

  useEffect(() => {
    const el = ref.current;
    if (!el || hasAnimatedRef.current || prefersReducedMotion()) return;
    if (typeof IntersectionObserver === "undefined") return;

    const runRoll = () => {
      if (hasAnimatedRef.current) return;
      hasAnimatedRef.current = true;
      if (target === 0) {
        setDisplay(0);
        setStamped(true);
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const elapsed = now - start;
        const progress = Math.min(1, elapsed / durationMs);
        // Ease-out cubic
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(target * eased);
        if (progress < 1) {
          window.requestAnimationFrame(step);
        } else {
          setDisplay(target);
        }
      };
      setDisplay(0);
      window.requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            runRoll();
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [target, durationMs]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString();

  return (
    <span
      ref={ref}
      data-testid={testId}
      className={[stamped ? "inline-block animate-fl-stamp" : "inline-block", className]
        .filter(Boolean)
        .join(" ")}
    >
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export type StampTone = "res" | "avail" | "urgent" | "gold" | "ink";

const STAMP_COLORS: Record<StampTone, string> = {
  res: "border-res text-res bg-cream/90",
  avail: "border-avail text-avail bg-cream/90",
  urgent: "border-urgent text-urgent bg-cream/90",
  gold: "border-ink text-ink bg-gold",
  ink: "border-ink text-ink bg-cream/90",
};

/**
 * Tactile rubber-stamp pop badge (`scale(2.2) rotate(-6deg) -> scale(1)`).
 */
export function Stamp({
  label,
  tone = "res",
  size = "md",
  className = "",
  "data-testid": testId,
}: {
  label: string;
  tone?: StampTone;
  size?: "sm" | "md" | "lg";
  className?: string;
  "data-testid"?: string;
}) {
  const sizeClass =
    size === "sm"
      ? "border-[3px] px-2.5 py-0.5 text-lg rounded-[10px]"
      : size === "lg"
        ? "border-4 px-4 py-1 text-4xl rounded-[14px]"
        : "border-[3.5px] px-3 py-0.5 text-2xl rounded-[12px]";

  return (
    <span
      data-testid={testId}
      className={[
        "inline-block font-display-heading uppercase leading-none -rotate-6 animate-fl-stamp select-none",
        STAMP_COLORS[tone],
        sizeClass,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {label}
    </span>
  );
}

/**
 * Subtle route entrance wrapper for smooth page transitions across `apps/web`.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="animate-fl-page-in">
      {children}
    </div>
  );
}

export type BannerTone = "sage" | "peach" | "gold" | "orange" | "forest" | "cream";

const BANNER_STYLES: Record<BannerTone, string> = {
  sage: "bg-sage text-ink",
  peach: "bg-peach text-ink",
  gold: "bg-gold text-ink",
  orange: "bg-orange text-ink",
  forest: "bg-forest text-cream",
  cream: "bg-cream text-ink",
};

/**
 * Bold neo-brutalist color-blocked page header band so every route shares the
 * poster energy and typography scale of the landing page.
 */
export function PageBanner({
  tone = "sage",
  badge,
  title,
  subtitle,
  sticker,
  actions,
}: {
  tone?: BannerTone;
  badge?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  sticker?: string;
  actions?: ReactNode;
}) {
  const isDark = tone === "forest";
  return (
    <section
      className={`border-b-[3px] border-ink px-4 py-7 sm:px-6 sm:py-9 ${BANNER_STYLES[tone]}`}
    >
      <div className="relative mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          {badge && <div className="flex flex-wrap items-center gap-2">{badge}</div>}
          <h1
            className={`text-4xl sm:text-6xl leading-[0.94] ${isDark ? "text-cream" : "text-ink"}`}
          >
            {title}
          </h1>
          {subtitle && (
            <p
              className={`text-sm font-semibold sm:text-base ${
                isDark ? "text-cream/85" : "text-ink/80"
              }`}
            >
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {sticker && (
            <span
              aria-hidden="true"
              className="hidden sm:inline-block rotate-3 rounded-full border-2 border-ink bg-gold px-3.5 py-1 font-display-heading text-sm text-ink shadow-brutal-sm"
            >
              {sticker}
            </span>
          )}
          {actions}
        </div>
      </div>
    </section>
  );
}
