import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

const FIELD_BASE =
  "mt-1.5 w-full rounded-[14px] border-[2.5px] border-ink bg-white px-3.5 py-2.5 text-sm font-semibold text-ink placeholder:text-ink/50 min-h-12";

export function FieldLabel({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block text-sm font-bold text-ink ${className}`}>
      <span className="flex flex-wrap items-baseline justify-between gap-1">
        <span>{label}</span>
        {hint && <span className="text-xs font-semibold text-ink/70">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function Input({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${FIELD_BASE} ${className}`} {...rest} />;
}

export function Select({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${FIELD_BASE} ${className}`} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({
  className = "",
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${FIELD_BASE} min-h-24 ${className}`} {...rest} />;
}
