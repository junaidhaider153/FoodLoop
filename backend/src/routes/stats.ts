import { Router } from "express";
import { prisma } from "../db";
import {
  FOOD_CATEGORIES,
  LISTING_STATUSES,
  RESERVATION_STATUSES,
  ROLES,
} from "../lib/statuses";
import { impactSummary } from "../services/aiService";

export const statsRouter = Router();

function buildZeroedFallback() {
  const byCategory = FOOD_CATEGORIES.map((category) => ({
    category,
    meals: 0,
  }));
  return {
    mealsRescued: 0,
    donors: 0,
    ngos: 0,
    totalListings: 0,
    collectedReservations: 0,
    expiredListings: 0,
    byCategory,
    summary:
      "FoodLoop is ready to connect local donors with nearby NGOs. Connect your Supabase Postgres database and complete your first rescue to see live community impact here.",
    summarySource: "fallback" as const,
  };
}

statsRouter.get("/impact", async (_req, res) => {
  try {
    const [
      donors,
      ngos,
      totalListings,
      expiredListings,
      collectedReservationsList,
    ] = await Promise.all([
      prisma.user.count({ where: { role: ROLES.DONOR } }),
      prisma.user.count({ where: { role: ROLES.NGO } }),
      prisma.listing.count(),
      prisma.listing.count({ where: { status: LISTING_STATUSES.EXPIRED } }),
      prisma.reservation.findMany({
        where: { status: RESERVATION_STATUSES.COLLECTED },
        select: {
          quantity: true,
          listing: { select: { category: true } },
        },
      }),
    ]);

    const mealsRescued = collectedReservationsList.reduce(
      (sum, r) => sum + r.quantity,
      0
    );
    const collectedReservations = collectedReservationsList.length;

    const categoryTotals: Record<string, number> = {};
    for (const cat of FOOD_CATEGORIES) {
      categoryTotals[cat] = 0;
    }
    for (const r of collectedReservationsList) {
      const cat = r.listing.category || "other";
      categoryTotals[cat] = (categoryTotals[cat] || 0) + r.quantity;
    }

    const byCategory = Object.entries(categoryTotals).map(
      ([category, meals]) => ({
        category,
        meals,
      })
    );

    const summary = await impactSummary({
      mealsRescued,
      donors,
      ngos,
      totalListings,
      collectedReservations,
      expiredListings,
    });

    res.setHeader(
      "Cache-Control",
      "public, s-maxage=60, stale-while-revalidate=120"
    );
    return res.json({
      mealsRescued,
      donors,
      ngos,
      totalListings,
      collectedReservations,
      expiredListings,
      byCategory,
      summary: summary.text,
      summarySource: summary.source,
    });
  } catch (err) {
    console.warn(
      "Database unavailable for /api/stats/impact, returning zeroed fallback:",
      err instanceof Error ? err.message : err
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json(buildZeroedFallback());
  }
});
