import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";

export type ButtonVariant = "gold" | "forest" | "orange" | "cream" | "sage" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  gold: "bg-gold text-ink",
  forest: "bg-forest text-cream",
  orange: "bg-orange text-ink",
  cream: "bg-cream text-ink",
  sage: "bg-sage text-ink",
  danger: "bg-urgent text-cream",
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: "px-3.5 py-1.5 text-xs brutal-press-sm min-h-9",
  md: "px-5 py-2.5 text-sm brutal-press min-h-11",
  lg: "px-6 py-3 text-base brutal-press min-h-12",
};

export function buttonClasses(
  variant: ButtonVariant = "gold",
  size: ButtonSize = "md",
  className = ""
): string {
  return [
    "inline-flex items-center justify-center gap-2 rounded-full border-[2.5px] border-ink font-extrabold leading-tight cursor-pointer select-none no-underline disabled:cursor-not-allowed disabled:opacity-55",
    VARIANT_STYLES[variant],
    SIZE_STYLES[size],
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function Button({
  variant = "gold",
  size = "md",
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={buttonClasses(variant, size, className)} {...rest}>
      {children}
    </button>
  );
}

export interface ButtonLinkProps {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: ReactNode;
  "data-testid"?: string;
  target?: string;
  rel?: string;
}

export function ButtonLink({
  href,
  variant = "gold",
  size = "md",
  className = "",
  children,
  target,
  rel,
  "data-testid": testId,
}: ButtonLinkProps) {
  if (href.startsWith("http://") || href.startsWith("https://") || href.startsWith("mailto:")) {
    return (
      <a
        href={href}
        target={target}
        rel={rel}
        data-testid={testId}
        className={buttonClasses(variant, size, className)}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={href} data-testid={testId} className={buttonClasses(variant, size, className)}>
      {children}
    </Link>
  );
}
