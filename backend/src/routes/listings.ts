import { Router } from "express";
import { z } from "zod";
import { FOOD_CATEGORIES, ROLES } from "../lib/statuses";
import { requireAuth, requireRole } from "../middleware/auth";
import {
  cancelListing,
  createListing,
  getAvailableListingsForNgo,
  getDonorListings,
  getListingDetail,
} from "../services/listingService";
import { reserveListing } from "../services/reservationService";

export const listingsRouter = Router();

const createListingSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1000).optional().default(""),
  category: z.enum(FOOD_CATEGORIES).default("other"),
  allergens: z.array(z.string().trim().min(1).max(40)).default([]),
  unit: z.string().trim().min(1).max(30).default("meals"),
  quantityTotal: z.coerce.number().int().min(1).max(5000),
  pickupAddress: z.string().trim().min(3).max(250),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  deadline: z.coerce.date(),
  safetyNote: z.string().trim().max(400).optional().nullable(),
  aiSuggested: z.boolean().optional().default(false),
});

const reserveSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(5000),
});

listingsRouter.post(
  "/",
  requireAuth,
  requireRole(ROLES.DONOR),
  async (req, res, next) => {
    try {
      const data = createListingSchema.parse(req.body);
      const listing = await createListing(req.user!.userId, data);
      res.status(201).json({ listing });
    } catch (err) {
      next(err);
    }
  }
);

listingsRouter.get(
  "/mine",
  requireAuth,
  requireRole(ROLES.DONOR),
  async (req, res, next) => {
    try {
      const listings = await getDonorListings(req.user!.userId);
      res.json({ listings });
    } catch (err) {
      next(err);
    }
  }
);

listingsRouter.get(
  "/",
  requireAuth,
  requireRole(ROLES.NGO),
  async (req, res, next) => {
    try {
      const category =
        typeof req.query.category === "string" ? req.query.category : undefined;
      const maxDistanceKm = req.query.maxDistanceKm
        ? Number(req.query.maxDistanceKm)
        : undefined;
      const lat = req.query.lat ? Number(req.query.lat) : undefined;
      const lng = req.query.lng ? Number(req.query.lng) : undefined;

      const listings = await getAvailableListingsForNgo(req.user!.userId, {
        category,
        maxDistanceKm: Number.isFinite(maxDistanceKm) ? maxDistanceKm : undefined,
        lat: Number.isFinite(lat) ? lat : undefined,
        lng: Number.isFinite(lng) ? lng : undefined,
      });

      res.json({ listings });
    } catch (err) {
      next(err);
    }
  }
);

listingsRouter.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const listing = await getListingDetail(
      req.params.id,
      req.user!.userId,
      req.user!.role
    );
    res.json({ listing });
  } catch (err) {
    next(err);
  }
});

listingsRouter.patch(
  "/:id/cancel",
  requireAuth,
  requireRole(ROLES.DONOR),
  async (req, res, next) => {
    try {
      const listing = await cancelListing(req.params.id, req.user!.userId);
      res.json({ listing });
    } catch (err) {
      next(err);
    }
  }
);

listingsRouter.post(
  "/:id/reserve",
  requireAuth,
  requireRole(ROLES.NGO),
  async (req, res, next) => {
    try {
      const { quantity } = reserveSchema.parse(req.body);
      const result = await reserveListing(
        req.params.id,
        req.user!.userId,
        quantity
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);
