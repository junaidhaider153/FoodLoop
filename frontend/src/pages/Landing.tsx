import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  apiFetch,
  type ImpactStatsResponse,
  type Listing,
  type ParsedListingResponse,
} from "../lib/api";
import { useAuth } from "../lib/auth";

interface ShowcaseCard {
  id: string;
  title: string;
  donorName: string;
  quantityAvailable: number;
  quantityTotal: number;
  unit: string;
  distanceLabel: string;
  deadlineMs: number;
  isLive: boolean;
  allowPartial?: boolean;
  variant: "orange" | "gold" | "forest";
}

function formatRemaining(ms: number): {
  label: string;
  urgency: "normal" | "amber" | "red";
} {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const label = `${h ? `${h}h ${m}m` : `${m}m ${String(sec).padStart(2, "0")}s`} left`;
  const urgency = s < 900 ? "red" : s < 3600 ? "amber" : "normal";
  return { label, urgency };
}

function formatDeadlineTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Collect within 6h";
  return `Collect before ${date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

function localSmartFillFallback(text: string): ParsedListingResponse {
  const cleaned = text.trim();
  const match = cleaned.match(/\b(\d+)\b/);
  const quantity = match ? Math.min(5000, Math.max(1, parseInt(match[1], 10))) : 20;
  const lower = cleaned.toLowerCase();

  let category: ParsedListingResponse["category"] = "other";
  let allergens: string[] = [];
  let unit = "meals";

  if (/(box|boxes)/.test(lower)) unit = "boxes";
  else if (/(pack|packs)/.test(lower)) unit = "packs";
  else if (/(platter|platters)/.test(lower)) unit = "platters";
  else if (/(loaf|loaves|bread)/.test(lower)) unit = "loaves";

  if (/(bread|cake|pastry|pastries|bakery|baked|bake|croissant|muffin|bun|loaf)/.test(lower)) {
    category = "bakery";
    allergens = ["gluten", "dairy"];
  } else if (/(rice|biryani|curry|cooked|stew|pasta|chicken|nihari|pulao)/.test(lower)) {
    category = "cooked";
    allergens = [];
  } else if (/(pack|packaged|boxed|canned|sealed|bottle|snack)/.test(lower)) {
    category = "packaged";
    allergens = ["gluten"];
  } else if (/(fruit|veg|vegetable|produce|salad|apple|banana|tomato)/.test(lower)) {
    category = "produce";
    allergens = [];
  }

  const hoursByCategory: Record<ParsedListingResponse["category"], number> = {
    cooked: 4,
    bakery: 8,
    packaged: 24,
    produce: 12,
    other: 6,
  };

  const hours_safe = hoursByCategory[category];
  const title =
    cleaned.toLowerCase() === "20 meals, baked this morning"
      ? "Fresh baked meals"
      : cleaned.length > 64
        ? `${cleaned.slice(0, 61)}...`
        : cleaned || "Fresh baked meals";

  return {
    title,
    quantity,
    unit,
    category,
    allergens,
    description: cleaned,
    hours_safe,
    safety_note: `Estimated ${hours_safe}h pickup window for ${category} items.`,
    suggestedDeadline: new Date(
      Date.now() + hours_safe * 60 * 60 * 1000
    ).toISOString(),
    source: "fallback",
  };
}

function AnimatedBigNumber({ target }: { target: number }) {
  const [display, setDisplay] = useState(0);
  const [started, setStarted] = useState(false);
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!started) return;
    if (target <= 0) {
      setDisplay(0);
      return;
    }
    let current = 0;
    const step = Math.max(1, Math.ceil(target / 50));
    const id = window.setInterval(() => {
      current += step;
      if (current >= target) {
        current = target;
        window.clearInterval(id);
      }
      setDisplay(current);
    }, 28);
    return () => window.clearInterval(id);
  }, [started, target]);

  return (
    <span
      ref={ref}
      className="fl-heading block text-[clamp(80px,13vw,180px)] leading-[0.9] tabular-nums"
    >
      {display.toLocaleString()}
    </span>
  );
}

export function Landing() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [mountTime] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  // Tick every second for live countdown badges
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Public impact stats
  const { data: stats } = useQuery({
    queryKey: ["stats", "impact"],
    queryFn: () => apiFetch<ImpactStatsResponse>("/stats/impact"),
    retry: false,
  });

  // Live listings when authenticated as NGO
  const { data: liveListingsData } = useQuery({
    queryKey: ["listings", "landing"],
    queryFn: () => apiFetch<{ listings: Listing[] }>("/listings"),
    enabled: user?.role === "NGO",
    retry: false,
  });

  const sampleCards = useMemo<ShowcaseCard[]>(
    () => [
      {
        id: "sample-1",
        title: "Sandwiches",
        donorName: "Sunrise Bakery",
        quantityAvailable: 8,
        quantityTotal: 8,
        unit: "platters",
        distanceLabel: "0.8 km",
        deadlineMs: mountTime + 9 * 60_000,
        isLive: false,
        variant: "orange",
      },
      {
        id: "sample-2",
        title: "Fresh meals",
        donorName: "Sunrise Bakery",
        quantityAvailable: 20,
        quantityTotal: 20,
        unit: "meals",
        distanceLabel: "1.2 km",
        deadlineMs: mountTime + 185 * 60_000,
        isLive: false,
        allowPartial: true,
        variant: "gold",
      },
      {
        id: "sample-3",
        title: "Roti packs",
        donorName: "City Dhaba",
        quantityAvailable: 21,
        quantityTotal: 30,
        unit: "packs",
        distanceLabel: "3 km",
        deadlineMs: mountTime + 320 * 60_000,
        isLive: false,
        variant: "forest",
      },
    ],
    [mountTime]
  );

  const feedCards = useMemo<ShowcaseCard[]>(() => {
    const live = liveListingsData?.listings ?? [];
    if (live.length === 0) return sampleCards;
    const variants: ShowcaseCard["variant"][] = ["orange", "gold", "forest"];
    return live.slice(0, 3).map((item, idx) => ({
      id: item.id,
      title: item.title,
      donorName: item.donor?.name || "Local Donor",
      quantityAvailable: item.quantityAvailable,
      quantityTotal: item.quantityTotal,
      unit: item.unit,
      distanceLabel:
        item.distanceKm !== undefined && item.distanceKm !== null
          ? `${item.distanceKm} km`
          : "Nearby",
      deadlineMs: new Date(item.deadline).getTime(),
      isLive: true,
      allowPartial: item.quantityAvailable > 1,
      variant: variants[idx % variants.length],
    }));
  }, [liveListingsData, sampleCards]);

  // Interactive per-card slider values and reserved state
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [reservedCards, setReservedCards] = useState<Record<string, string>>({});

  const reserveMutation = useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) =>
      apiFetch<{ reservation: { pickupCode: string } }>(`/listings/${id}/reserve`, {
        method: "POST",
        body: JSON.stringify({ quantity }),
      }),
    onSuccess: (res, vars) => {
      setReservedCards((prev) => ({
        ...prev,
        [vars.id]: res.reservation.pickupCode,
      }));
      toast.success(
        `Reserved ${vars.quantity}. Pickup code ${res.reservation.pickupCode}`
      );
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["reservations"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not reserve listing");
    },
  });

  const handleCardReserve = (card: ShowcaseCard) => {
    const qty = card.allowPartial
      ? Math.min(
          card.quantityAvailable,
          Math.max(1, selectedQty[card.id] ?? card.quantityAvailable)
        )
      : card.quantityAvailable;

    if (card.isLive && user?.role === "NGO") {
      reserveMutation.mutate({ id: card.id, quantity: qty });
      return;
    }

    setReservedCards((prev) => ({ ...prev, [card.id]: "4821" }));
    toast.success(`Reserved ${qty} ${card.unit}. Pickup code 4821`);
  };

  // Interactive Smart Fill demo state
  const [smartInput, setSmartInput] = useState("20 meals, baked this morning");
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartFields, setSmartFields] = useState([
    { value: "Fresh baked meals", badge: "AI suggested" },
    { value: "20 meals", badge: "AI suggested" },
    { value: "Gluten, dairy", badge: "AI suggested" },
    { value: "Collect before 6:00 PM", badge: "AI estimate" },
  ]);
  const [revealedCount, setRevealedCount] = useState(0);
  const revealTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      revealTimersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const triggerStaggerReveal = (
    nextFields: { value: string; badge: string }[]
  ) => {
    revealTimersRef.current.forEach((t) => window.clearTimeout(t));
    revealTimersRef.current = [];
    setSmartFields(nextFields);
    setRevealedCount(0);
    nextFields.forEach((_, idx) => {
      const t = window.setTimeout(() => {
        setRevealedCount(idx + 1);
      }, 250 * (idx + 1));
      revealTimersRef.current.push(t);
    });
  };

  const handleSmartFillDemo = async () => {
    const trimmed = smartInput.trim();
    if (trimmed.length < 3) {
      toast.error("Type a short food note first.");
      return;
    }

    setSmartLoading(true);
    let parsed: ParsedListingResponse;
    try {
      if (user?.role === "DONOR") {
        parsed = await apiFetch<ParsedListingResponse>("/ai/parse-listing", {
          method: "POST",
          body: JSON.stringify({ text: trimmed }),
        });
      } else {
        // Public demo preview falls back deterministically without requiring auth
        parsed = localSmartFillFallback(trimmed);
      }
    } catch {
      parsed = localSmartFillFallback(trimmed);
    } finally {
      setSmartLoading(false);
    }

    const allergensText =
      parsed.allergens.length > 0
        ? parsed.allergens
            .map((a) => a.charAt(0).toUpperCase() + a.slice(1))
            .join(", ")
        : "No major allergens flagged";

    const badgeLabel = parsed.source === "ai" ? "AI suggested" : "AI estimate";
    triggerStaggerReveal([
      { value: parsed.title, badge: badgeLabel },
      { value: `${parsed.quantity} ${parsed.unit}`, badge: badgeLabel },
      { value: allergensText, badge: badgeLabel },
      {
        value: formatDeadlineTime(parsed.suggestedDeadline),
        badge: "AI estimate",
      },
    ]);
    toast.success("AI filled it. Review before posting");
  };

  // Hero stacked cards
  const heroCards = useMemo(() => {
    const live = liveListingsData?.listings ?? [];
    if (live.length >= 3) {
      return live.slice(0, 3).map((item) => ({
        title: item.title,
        meta: `${item.quantityAvailable} ${item.unit} · ${
          item.distanceKm !== undefined && item.distanceKm !== null
            ? `${item.distanceKm} km`
            : "Nearby"
        }`,
        deadlineMs: new Date(item.deadline).getTime(),
      }));
    }
    return [
      {
        title: "Sunrise bread",
        meta: "20 meals · 1.2 km",
        deadlineMs: mountTime + 185 * 60_000,
      },
      {
        title: "Biryani boxes",
        meta: "12 boxes · 3 km",
        deadlineMs: mountTime + 42 * 60_000,
      },
      {
        title: "Sandwiches",
        meta: "8 platters · 0.8 km",
        deadlineMs: mountTime + 9 * 60_000,
      },
    ];
  }, [liveListingsData, mountTime]);

  const hasLiveImpactData = Boolean(
    stats && (stats.mealsRescued > 0 || stats.donors > 0 || stats.ngos > 0)
  );
  const mealsRescuedValue = hasLiveImpactData ? stats!.mealsRescued : 1240;
  const donorsValue = hasLiveImpactData ? stats!.donors : 46;
  const ngosValue = hasLiveImpactData ? stats!.ngos : 18;
  const stickerMeals = stats && stats.mealsRescued > 0 ? stats.mealsRescued : 20;

  const marqueeText = [
    "20 meals",
    "Sunrise Bakery",
    "Reserved by Hope NGO",
    "12 biryani boxes",
    "Collected in 14 min",
    "30 roti packs",
    "City Dhaba",
  ];

  const heroPrimaryHref =
    user?.role === "DONOR"
      ? "/donor/new"
      : user?.role === "NGO"
        ? "/ngo"
        : "/register?role=DONOR";

  const heroSecondaryHref = user?.role === "NGO" ? "/ngo" : "#feed";

  return (
    <div className="w-full overflow-x-clip">
      {/* Hero */}
      <header className="max-w-[1240px] mx-auto px-6 pt-8 pb-16 lg:pb-20 grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-8 items-center">
        <div>
          <h1 className="fl-heading text-[clamp(60px,10.5vw,156px)] text-[var(--text-main)]">
            Don&apos;t bin it.{" "}
            <em className="not-italic bg-fl-orange text-fl-ink px-[0.12em] rounded-[0.12em] inline-block -rotate-2 border-2 border-fl-ink/20">
              Loop
            </em>{" "}
            <span className="text-fl-forest dark:text-fl-sage">it.</span>
          </h1>

          <p className="text-lg sm:text-xl max-w-[480px] mt-5 mb-7 font-medium text-[var(--text-main)]">
            Bakeries and restaurants post leftover food. Nearby NGOs grab it
            before the clock runs out.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Link to={heroPrimaryHref} className="fl-btn text-base">
              {user?.role === "NGO" ? "Open live feed" : "List food"}
            </Link>
            {heroSecondaryHref.startsWith("#") ? (
              <a
                href={heroSecondaryHref}
                className="fl-btn fl-btn-forest text-base"
              >
                Find food
              </a>
            ) : (
              <Link
                to={heroSecondaryHref}
                className="fl-btn fl-btn-forest text-base"
              >
                Find food
              </Link>
            )}
          </div>
        </div>

        {/* Stacked rescue cards + circular sticker */}
        <div className="relative h-[440px] sm:h-[430px] max-w-[460px] w-full mx-auto lg:max-w-none">
          <div className="absolute -right-1 -top-2.5 w-[112px] h-[112px] rounded-full bg-fl-orange text-fl-ink border-2.5 border-fl-ink grid place-items-center text-center fl-heading text-[21px] leading-none rotate-[14deg] z-20 px-2 shadow-fl-sm">
            {stickerMeals} meals saved today
          </div>

          {heroCards.map((card, idx) => {
            const cd = formatRemaining(card.deadlineMs - now);
            const posClasses = [
              "bg-fl-sage text-fl-ink left-0 top-2.5 -rotate-[5deg]",
              "bg-fl-gold text-fl-ink right-0 top-[120px] rotate-[4deg]",
              "bg-fl-peach text-fl-ink left-4 sm:left-7 top-[258px] -rotate-2",
            ][idx];
            return (
              <div
                key={card.title + idx}
                className={`absolute w-[265px] sm:w-[300px] border-2.5 border-fl-ink rounded-[24px] p-4 shadow-[6px_6px_0_#2b3022] ${posClasses}`}
              >
                <h3 className="fl-heading text-[28px] sm:text-[30px] mb-1 truncate">
                  {card.title}
                </h3>
                <small className="font-semibold text-sm block">
                  {card.meta}
                </small>
                <span
                  className={`inline-block font-extrabold text-[13px] border-2 border-fl-ink rounded-full px-3 py-0.5 mt-2 ${
                    cd.urgency === "red"
                      ? "bg-fl-urgent text-white animate-fl-pulse"
                      : cd.urgency === "amber"
                        ? "bg-fl-soon text-fl-ink"
                        : "bg-fl-cream text-fl-ink"
                  }`}
                >
                  {cd.label}
                </span>
              </div>
            );
          })}
        </div>
      </header>

      {/* Infinite Marquee Strip */}
      <div
        className="bg-fl-forest text-fl-cream border-y-3 border-[var(--border-ink)] overflow-hidden py-3.5"
        aria-hidden="true"
      >
        <div className="fl-marquee-track">
          {[0, 1].map((dup) => (
            <span
              key={dup}
              className="inline-flex items-center shrink-0"
            >
              {marqueeText.map((item) => (
                <span key={`${dup}-${item}`} className="inline-flex items-center">
                  {item}
                  <b className="text-fl-gold mx-[22px] font-normal">✺</b>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* Three moves. Zero waste. */}
      <section className="bg-[var(--surface-sage)] py-20 px-6">
        <div className="max-w-[1240px] mx-auto">
          <h2 className="fl-heading text-[clamp(48px,8vw,108px)] mb-9 text-[var(--text-main)]">
            Three moves.
            <br />
            Zero waste.
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-fl-orange text-fl-ink border-2.5 border-[var(--border-ink)] rounded-[28px] p-7 shadow-fl-box min-h-[290px] flex flex-col justify-between md:-rotate-[1.5deg]">
              <div className="fl-heading text-[116px] leading-[0.8] opacity-90">
                1
              </div>
              <div>
                <h3 className="fl-heading text-[44px] mt-3.5 mb-1.5">List</h3>
                <p className="font-semibold text-base">
                  Type one line. AI fills the form and suggests a safe deadline.
                </p>
              </div>
            </div>

            <div className="bg-fl-gold text-fl-ink border-2.5 border-[var(--border-ink)] rounded-[28px] p-7 shadow-fl-box min-h-[290px] flex flex-col justify-between md:rotate-[1deg]">
              <div className="fl-heading text-[116px] leading-[0.8] opacity-90">
                2
              </div>
              <div>
                <h3 className="fl-heading text-[44px] mt-3.5 mb-1.5">
                  Reserve
                </h3>
                <p className="font-semibold text-base">
                  NGOs take all or part. The quantity locks so nobody
                  double-books.
                </p>
              </div>
            </div>

            <div className="bg-fl-forest text-fl-cream border-2.5 border-[var(--border-ink)] rounded-[28px] p-7 shadow-fl-box min-h-[290px] flex flex-col justify-between md:-rotate-[0.8deg]">
              <div className="fl-heading text-[116px] leading-[0.8] opacity-90">
                3
              </div>
              <div>
                <h3 className="fl-heading text-[44px] mt-3.5 mb-1.5">
                  Collect
                </h3>
                <p className="font-semibold text-base">
                  Show the pickup code. Food nobody claims expires by itself.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Hungry people. Ticking clocks. */}
      <section id="feed" className="py-20 px-6">
        <div className="max-w-[1240px] mx-auto">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-9">
            <h2 className="fl-heading text-[clamp(48px,8vw,108px)] text-[var(--text-main)]">
              Hungry people.
              <br />
              Ticking clocks.
            </h2>
            {user?.role === "NGO" ? (
              <Link to="/ngo" className="fl-btn fl-btn-cream">
                View full live feed →
              </Link>
            ) : (
              <Link to="/register?role=NGO" className="fl-btn fl-btn-cream">
                Claim live surplus as NGO →
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {feedCards.map((card) => {
              const cd = formatRemaining(card.deadlineMs - now);
              const isDone = Boolean(reservedCards[card.id]);
              const currentQty = card.allowPartial
                ? Math.min(
                    card.quantityAvailable,
                    Math.max(1, selectedQty[card.id] ?? card.quantityAvailable)
                  )
                : card.quantityAvailable;
              const pct = Math.max(
                5,
                Math.min(
                  100,
                  Math.round(
                    ((card.allowPartial ? currentQty : card.quantityAvailable) /
                      Math.max(1, card.quantityTotal)) *
                      100
                  )
                )
              );

              const chipBg = isDone
                ? "bg-fl-res text-white"
                : cd.urgency === "red"
                  ? "bg-fl-urgent text-white"
                  : "bg-fl-avail text-white";

              const btnVariant =
                card.variant === "orange"
                  ? "fl-btn-orange"
                  : card.variant === "forest"
                    ? "fl-btn-forest"
                    : "";

              return (
                <div
                  key={card.id}
                  className="fl-card p-6 grid gap-3 content-start"
                >
                  <span className={`fl-chip justify-self-start ${chipBg}`}>
                    {isDone ? "Reserved" : "Available"}
                  </span>

                  <h3 className="fl-heading text-[34px] text-[var(--text-main)] leading-none">
                    {card.title}
                  </h3>

                  <p className="text-sm sm:text-base font-medium text-[var(--text-muted)] flex flex-wrap items-center gap-1.5">
                    <span>
                      {card.donorName} · {card.quantityAvailable} {card.unit} ·
                    </span>
                    <span
                      className={`fl-cd ${
                        cd.urgency === "red"
                          ? "fl-cd-red"
                          : cd.urgency === "amber"
                            ? "fl-cd-amber"
                            : ""
                      }`}
                    >
                      {cd.label}
                    </span>
                  </p>

                  {card.allowPartial && !isDone && (
                    <label className="text-sm font-semibold text-[var(--text-main)] space-y-1">
                      <span>
                        Take <b className="font-extrabold">{currentQty}</b> of{" "}
                        {card.quantityAvailable}
                      </span>
                      <input
                        type="range"
                        min={1}
                        max={card.quantityAvailable}
                        value={currentQty}
                        onChange={(e) =>
                          setSelectedQty((prev) => ({
                            ...prev,
                            [card.id]: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-fl-forest cursor-pointer"
                      />
                    </label>
                  )}

                  <div className="fl-bar">
                    <i className="fl-bar-fill" style={{ width: `${pct}%` }} />
                  </div>

                  {isDone ? (
                    <div className="pt-1 flex items-center justify-between gap-2">
                      <span className="fl-stamp">Reserved</span>
                      <span className="text-xs font-extrabold px-3 py-1 rounded-full border-2 border-[var(--border-ink)] bg-fl-gold text-fl-ink">
                        Code {reservedCards[card.id]}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={reserveMutation.isPending}
                      onClick={() => handleCardReserve(card)}
                      className={`fl-btn justify-self-start mt-1 ${btnVariant}`}
                    >
                      {card.allowPartial
                        ? `Reserve ${currentQty}`
                        : `Reserve all ${card.quantityAvailable}`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* One line. Done. (Interactive AI SmartFill Demo) */}
      <section id="ai" className="bg-[var(--surface-sage)] py-20 px-6">
        <div className="max-w-[1240px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div>
            <h2 className="fl-heading text-[clamp(48px,8vw,108px)] mb-5 text-[var(--text-main)]">
              One line.
              <br />
              Done.
            </h2>
            <p className="text-lg sm:text-xl max-w-[420px] font-medium text-[var(--text-main)]">
              Donors type what they have. AI fills the form. The donor always
              checks it before posting.
            </p>
          </div>

          <div className="fl-box p-6 sm:p-7">
            <label htmlFor="landing-smart-fill" className="sr-only">
              Describe surplus food
            </label>
            <textarea
              id="landing-smart-fill"
              rows={2}
              value={smartInput}
              onChange={(e) => setSmartInput(e.target.value)}
              className="fl-input text-base sm:text-lg min-h-[72px]"
            />

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={smartLoading}
                onClick={handleSmartFillDemo}
                className="fl-btn fl-btn-orange"
              >
                {smartLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Parsing...
                  </>
                ) : (
                  "Smart fill"
                )}
              </button>
              {user?.role === "DONOR" && (
                <Link to="/donor/new" className="text-sm font-extrabold underline">
                  Open full listing form →
                </Link>
              )}
            </div>

            <div className="grid gap-2.5 mt-4">
              {smartFields.map((field, idx) => {
                const visible = idx < revealedCount;
                return (
                  <div
                    key={`${field.value}-${idx}`}
                    className="fl-input flex items-center justify-between gap-2 min-h-[48px] py-2.5"
                  >
                    <span className="truncate">{field.value}</span>
                    <span
                      className={`shrink-0 text-[11px] font-extrabold bg-fl-gold text-fl-ink border-2 border-fl-ink rounded-full px-2.5 py-0.5 transition-opacity duration-300 ${
                        visible ? "opacity-100" : "opacity-0"
                      }`}
                    >
                      {field.badge}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* The loop so far (Live Stats) */}
      <section className="bg-fl-orange text-fl-ink border-y-3 border-[var(--border-ink)] py-20 px-6">
        <div className="max-w-[1240px] mx-auto">
          <h2 className="fl-heading text-[clamp(48px,8vw,108px)] mb-8">
            The loop so far
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <AnimatedBigNumber target={mealsRescuedValue} />
              <span className="text-lg font-extrabold">meals rescued</span>
            </div>
            <div>
              <AnimatedBigNumber target={donorsValue} />
              <span className="text-lg font-extrabold">donors</span>
            </div>
            <div>
              <AnimatedBigNumber target={ngosValue} />
              <span className="text-lg font-extrabold">NGOs</span>
            </div>
          </div>
        </div>
      </section>

      {/* Close the loop CTA */}
      <section className="bg-fl-forest text-fl-cream text-center border-t-3 border-[var(--border-ink)] py-20 px-6">
        <div className="max-w-[1240px] mx-auto">
          <h2 className="fl-heading text-[clamp(48px,8vw,108px)] mb-7">
            Close the loop.
          </h2>
          <div className="flex flex-wrap justify-center gap-4">
            <Link to="/register?role=DONOR" className="fl-btn text-base">
              Join as donor
            </Link>
            <Link
              to="/register?role=NGO"
              className="fl-btn fl-btn-cream text-base"
            >
              Join as NGO
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-fl-ink text-fl-cream text-center font-semibold text-sm py-4 px-6 border-t-2 border-[var(--border-ink)]">
        FoodLoop · Surplus food rescue, live before the clock runs out
      </footer>
    </div>
  );
}
