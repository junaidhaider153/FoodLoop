import type { HTMLAttributes, ReactNode } from "react";

export type CardTone = "cream" | "sage" | "peach" | "gold" | "orange" | "forest";

const TONE_STYLES: Record<CardTone, string> = {
  cream: "bg-cream text-ink",
  sage: "bg-sage text-ink",
  peach: "bg-peach text-ink",
  gold: "bg-gold text-ink",
  orange: "bg-orange text-ink",
  forest: "bg-forest text-cream",
};

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
  elevated?: boolean;
  interactive?: boolean;
  as?: "div" | "section" | "article";
  children: ReactNode;
}

export function Card({
  tone = "cream",
  elevated = true,
  interactive = false,
  as = "div",
  className = "",
  children,
  ...rest
}: CardProps) {
  const Component = as;
  return (
    <Component
      className={[
        "rounded-[24px] border-[2.5px] border-ink p-4 sm:p-6",
        elevated ? "shadow-brutal-lg" : "shadow-brutal-sm",
        interactive ? "card-interactive" : "",
        TONE_STYLES[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </Component>
  );
}
