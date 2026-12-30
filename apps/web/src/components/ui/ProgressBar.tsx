export interface ProgressBarProps {
  value: number;
  max: number;
  tone?: "avail" | "res" | "orange" | "gold";
  label?: string;
  className?: string;
}

const FILL_STYLES = {
  avail: "bg-avail",
  res: "bg-res",
  orange: "bg-orange",
  gold: "bg-gold",
};

export function ProgressBar({
  value,
  max,
  tone = "avail",
  label,
  className = "",
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));

  return (
    <div
      role="progressbar"
      aria-label={label ?? "Available quantity"}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={[
        "h-3 w-full overflow-hidden rounded-[9px] border-2 border-ink bg-peach",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        className={`h-full transition-[width] duration-200 ${FILL_STYLES[tone]}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
