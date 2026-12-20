import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { StatCounter } from "../components/StatCounter";
import { apiFetch, type ImpactStatsResponse } from "../lib/api";

const ZEROED_FALLBACK_STATS: ImpactStatsResponse = {
  mealsRescued: 0,
  donors: 0,
  ngos: 0,
  totalListings: 0,
  collectedReservations: 0,
  expiredListings: 0,
  byCategory: [
    { category: "cooked", meals: 0 },
    { category: "bakery", meals: 0 },
    { category: "packaged", meals: 0 },
    { category: "produce", meals: 0 },
    { category: "other", meals: 0 },
  ],
  summary:
    "FoodLoop is ready to connect local donors with nearby NGOs. Connect your backend and Supabase Postgres database to see live community impact here.",
  summarySource: "fallback",
};

export function Impact() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["stats", "impact"],
    queryFn: () => apiFetch<ImpactStatsResponse>("/stats/impact"),
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="max-w-[1240px] mx-auto px-6 py-10 space-y-6">
        <div className="h-12 w-64 bg-[var(--surface-sage)] rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-[26px] bg-[var(--surface-sage)] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  const stats = data ?? ZEROED_FALLBACK_STATS;
  const offlineFallback = isError || !data;

  return (
    <div className="max-w-[1240px] mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="fl-heading text-5xl sm:text-6xl text-[var(--text-main)]">
            The loop so far
          </h1>
          <p className="mt-1.5 text-sm sm:text-base font-medium text-[var(--text-muted)]">
            Live metrics across all donors and NGOs on FoodLoop.
          </p>
        </div>
        {offlineFallback && (
          <span className="fl-chip bg-fl-gold text-fl-ink">
            Offline preview · configure backend &amp; DB for live metrics
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
        <StatCounter value={stats.mealsRescued} label="Meals Rescued" />
        <StatCounter
          value={stats.collectedReservations}
          label="Pickups Completed"
        />
        <StatCounter value={stats.donors} label="Partner Donors" />
        <StatCounter value={stats.ngos} label="Active NGOs" />
      </div>

      <div className="fl-box bg-[var(--surface-sage)] p-6 space-y-2.5">
        <div className="flex items-center gap-2 text-fl-forest dark:text-fl-gold text-sm font-extrabold uppercase tracking-wide">
          <Sparkles className="w-4 h-4" />
          <span>Impact Summary</span>
          <span className="ml-auto fl-chip bg-fl-gold text-fl-ink">
            {stats.summarySource === "ai" ? "AI generated" : "Live summary"}
          </span>
        </div>
        <p className="text-base sm:text-lg font-medium text-[var(--text-main)] leading-relaxed">
          {stats.summary}
        </p>
      </div>

      <div className="fl-box p-6 space-y-4">
        <h2 className="fl-heading text-3xl text-[var(--text-main)]">
          Meals Rescued by Category
        </h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stats.byCategory}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#2b3022"
                opacity={0.18}
              />
              <XAxis dataKey="category" tick={{ fontSize: 12, fontWeight: 700 }} />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 12, fontWeight: 700 }}
              />
              <Tooltip />
              <Bar dataKey="meals" fill="#2F5D3A" radius={[10, 10, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
