export function FoodLoopLogo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const ringClass =
    size === "sm"
      ? "h-6 w-6 border-[4px]"
      : size === "lg"
        ? "h-9 w-9 border-[6px]"
        : "h-[30px] w-[30px] border-[5px]";
  const textClass =
    size === "sm" ? "text-2xl" : size === "lg" ? "text-4xl" : "text-[30px]";

  return (
    <span className="inline-flex items-center gap-2 font-display normal-case leading-none tracking-normal text-ink">
      <span
        aria-hidden="true"
        className={`inline-block shrink-0 rounded-full border-forest border-r-orange animate-fl-spin ${ringClass}`}
      />
      <span className={textClass}>FoodLoop</span>
    </span>
  );
}
