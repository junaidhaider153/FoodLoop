import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Loader2, Sparkles, WifiOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SmartFillBox } from "../components/SmartFillBox";
import {
  apiFetch,
  type FoodCategory,
  type Listing,
  type ParsedListingResponse,
} from "../lib/api";
import { useAuth } from "../lib/auth";
import { toDatetimeLocalValue } from "../lib/format";

const COMMON_ALLERGENS = ["gluten", "dairy", "nuts", "eggs", "soy", "seafood"];

export function NewListing() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const defaultDeadline = toDatetimeLocalValue(
    new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString()
  );

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<FoodCategory>("bakery");
  const [unit, setUnit] = useState("meals");
  const [quantityTotal, setQuantityTotal] = useState(10);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [pickupAddress, setPickupAddress] = useState(user?.address || "");
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [safetyNote, setSafetyNote] = useState("");
  const [aiSource, setAiSource] = useState<"ai" | "fallback" | null>(null);
  const [safetyConfirmed, setSafetyConfirmed] = useState(false);

  const handleParsed = (res: ParsedListingResponse) => {
    setTitle(res.title);
    setDescription(res.description);
    setCategory(res.category);
    setUnit(res.unit);
    setQuantityTotal(res.quantity);
    setAllergens(res.allergens);
    setDeadline(toDatetimeLocalValue(res.suggestedDeadline));
    setSafetyNote(res.safety_note);
    setAiSource(res.source);
  };

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const mutation = useMutation({
    mutationFn: () =>
      apiFetch<{ listing: Listing }>("/listings", {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          category,
          unit,
          quantityTotal: Number(quantityTotal),
          allergens,
          pickupAddress,
          lat: user?.lat ?? null,
          lng: user?.lng ?? null,
          deadline: new Date(deadline).toISOString(),
          safetyNote: safetyNote || null,
          aiSuggested: aiSource === "ai",
        }),
      }),
    onSuccess: () => {
      toast.success("Surplus listing published!");
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      navigate("/donor");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to publish listing");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!safetyConfirmed) {
      toast.error("Please confirm the food-safety checkbox before publishing.");
      return;
    }
    mutation.mutate();
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-10 space-y-6">
      <div>
        <h1 className="fl-heading text-5xl text-[var(--text-main)]">
          New Surplus Listing
        </h1>
        <p className="mt-1 text-sm sm:text-base font-medium text-[var(--text-muted)]">
          Post surplus food for nearby NGOs to reserve and collect.
        </p>
      </div>

      <SmartFillBox onParsed={handleParsed} />

      <form onSubmit={handleSubmit} className="fl-box p-6 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="fl-heading text-2xl text-[var(--text-main)]">
            Listing Details
          </h2>
          {aiSource === "ai" && (
            <span className="fl-chip bg-fl-gold text-fl-ink">
              <Sparkles className="w-3 h-3" /> AI suggested
            </span>
          )}
          {aiSource === "fallback" && (
            <span className="fl-chip bg-fl-peach text-fl-ink">
              <WifiOff className="w-3 h-3" /> Estimated (offline)
            </span>
          )}
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
            Title
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Fresh bread & pastry assortment"
            className="fl-input text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Preparation notes, packaging details..."
            className="fl-input text-sm"
          />
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FoodCategory)}
              className="fl-input text-sm"
            >
              <option value="bakery">Bakery</option>
              <option value="cooked">Cooked</option>
              <option value="packaged">Packaged</option>
              <option value="produce">Produce</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
              Quantity
            </label>
            <input
              type="number"
              min={1}
              max={5000}
              required
              value={quantityTotal}
              onChange={(e) => setQuantityTotal(Number(e.target.value))}
              className="fl-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
              Unit
            </label>
            <input
              type="text"
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="meals, boxes, loaves"
              className="fl-input text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wide mb-2">
            Allergens
          </label>
          <div className="flex flex-wrap gap-2">
            {COMMON_ALLERGENS.map((item) => {
              const selected = allergens.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleAllergen(item)}
                  className={`fl-chip cursor-pointer transition-colors ${
                    selected
                      ? "bg-fl-gold text-fl-ink"
                      : "bg-[var(--surface-card)] text-[var(--text-muted)]"
                  }`}
                >
                  {selected && <Check className="w-3 h-3" />}
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
              Pickup Address
            </label>
            <input
              type="text"
              required
              value={pickupAddress}
              onChange={(e) => setPickupAddress(e.target.value)}
              className="fl-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
              Collection Deadline
            </label>
            <input
              type="datetime-local"
              required
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="fl-input text-sm"
            />
          </div>
        </div>

        {safetyNote && (
          <div className="rounded-2xl bg-fl-gold/30 border-2 border-[var(--border-ink)] p-3.5 flex items-start gap-2.5 text-xs font-semibold text-[var(--text-main)]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-fl-urgent" />
            <div>
              <span className="font-extrabold">Safety note: </span>
              {safetyNote}
            </div>
          </div>
        )}

        <label className="flex items-start gap-2.5 text-sm font-bold text-[var(--text-main)] cursor-pointer">
          <input
            type="checkbox"
            checked={safetyConfirmed}
            onChange={(e) => setSafetyConfirmed(e.target.checked)}
            className="mt-1 w-4 h-4 accent-fl-forest"
          />
          <span>I confirm this food is fresh and properly stored.</span>
        </label>

        <button
          type="submit"
          disabled={mutation.isPending}
          className="fl-btn fl-btn-forest w-full text-base"
        >
          {mutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
          Publish Listing
        </button>
      </form>
    </div>
  );
}
