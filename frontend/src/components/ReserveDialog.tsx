import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Minus, Plus, ShoppingBag } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { apiFetch, type Listing } from "../lib/api";

export function ReserveDialog({ listing }: { listing: Listing }) {
  const [quantity, setQuantity] = useState(listing.quantityAvailable);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const mutation = useMutation({
    mutationFn: (qty: number) =>
      apiFetch(`/listings/${listing.id}/reserve`, {
        method: "POST",
        body: JSON.stringify({ quantity: qty }),
      }),
    onSuccess: () => {
      toast.success("Reserved successfully! Pickup code generated.");
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["listing", listing.id] });
      queryClient.invalidateQueries({ queryKey: ["reservations"] });
      navigate("/ngo/reservations");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not reserve listing");
      queryClient.invalidateQueries({ queryKey: ["listing", listing.id] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
    },
  });

  if (listing.status !== "AVAILABLE" || listing.quantityAvailable <= 0) {
    return (
      <div className="fl-card bg-[var(--surface-peach)] p-4 text-sm font-bold text-[var(--text-main)]">
        This listing is no longer available for reservation.
      </div>
    );
  }

  const maxQty = listing.quantityAvailable;
  const clampedQty = Math.min(maxQty, Math.max(1, quantity));
  const pct = Math.max(5, Math.round((clampedQty / maxQty) * 100));

  return (
    <div className="fl-box p-5 space-y-4">
      <div className="flex items-center justify-between">
        <span className="fl-heading text-2xl text-[var(--text-main)]">
          Reserve Quantity
        </span>
        <span className="fl-chip bg-fl-sage text-fl-ink">
          {maxQty} {listing.unit} left
        </span>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setQuantity((q) => Math.max(1, q - 1))}
          disabled={clampedQty <= 1 || mutation.isPending}
          className="p-2 rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-card)] hover:bg-fl-gold hover:text-fl-ink disabled:opacity-40"
        >
          <Minus className="w-4 h-4" />
        </button>

        <input
          type="range"
          min={1}
          max={maxQty}
          value={clampedQty}
          onChange={(e) => setQuantity(Number(e.target.value))}
          disabled={mutation.isPending}
          className="flex-1 accent-fl-forest cursor-pointer"
        />

        <button
          type="button"
          onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
          disabled={clampedQty >= maxQty || mutation.isPending}
          className="p-2 rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-card)] hover:bg-fl-gold hover:text-fl-ink disabled:opacity-40"
        >
          <Plus className="w-4 h-4" />
        </button>

        <div className="min-w-[80px] text-right font-extrabold text-[var(--text-main)] text-sm">
          {clampedQty} {listing.unit}
        </div>
      </div>

      <div className="fl-bar">
        <i className="fl-bar-fill" style={{ width: `${pct}%` }} />
      </div>

      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate(clampedQty)}
        className="fl-btn fl-btn-orange w-full text-base"
      >
        {mutation.isPending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Reserving...
          </>
        ) : (
          <>
            <ShoppingBag className="w-4 h-4" />
            Reserve {clampedQty} {listing.unit}
          </>
        )}
      </button>
    </div>
  );
}
