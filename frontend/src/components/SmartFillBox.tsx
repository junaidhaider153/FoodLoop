import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, type ParsedListingResponse } from "../lib/api";

export function SmartFillBox({
  onParsed,
}: {
  onParsed: (result: ParsedListingResponse) => void;
}) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSmartFill = async () => {
    if (text.trim().length < 3) {
      toast.error(
        "Describe the surplus food first (e.g. '20 meals, baked this morning')."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<ParsedListingResponse>("/ai/parse-listing", {
        method: "POST",
        body: JSON.stringify({ text: text.trim() }),
      });
      onParsed(res);
      toast.success(
        res.source === "ai"
          ? "AI filled it. Review before posting!"
          : "Filled using offline estimator. Review before posting!"
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Smart fill failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fl-box bg-[var(--surface-sage)] p-5 sm:p-6 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-fl-forest dark:text-fl-gold" />
          <h2 className="fl-heading text-2xl text-[var(--text-main)]">
            One line. Smart fill.
          </h2>
        </div>
        <span className="fl-chip bg-fl-gold text-fl-ink">AI powered</span>
      </div>
      <p className="text-sm font-medium text-[var(--text-muted)]">
        Type a quick note like &ldquo;20 meals, baked this morning&rdquo; or
        &ldquo;15 boxes of chicken biryani, cooked 1 hour ago&rdquo; and
        we&apos;ll pre-fill the form for you to check.
      </p>
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-start">
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g., 20 meals, baked this morning"
          className="fl-input flex-1 text-sm sm:text-base"
        />
        <button
          type="button"
          onClick={handleSmartFill}
          disabled={loading}
          className="fl-btn fl-btn-orange shrink-0"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Parsing...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Smart fill
            </>
          )}
        </button>
      </div>
    </div>
  );
}
