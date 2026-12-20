import { Router } from "express";
import { z } from "zod";
import { ROLES } from "../lib/statuses";
import { requireAuth, requireRole } from "../middleware/auth";
import {
  cancelReservation,
  collectReservation,
  getNgoReservations,
} from "../services/reservationService";

export const reservationsRouter = Router();

const collectSchema = z.object({
  pickupCode: z.string().trim().optional(),
});

reservationsRouter.get(
  "/mine",
  requireAuth,
  requireRole(ROLES.NGO),
  async (req, res, next) => {
    try {
      const reservations = await getNgoReservations(req.user!.userId);
      res.json({ reservations });
    } catch (err) {
      next(err);
    }
  }
);

reservationsRouter.patch(
  "/:id/collect",
  requireAuth,
  async (req, res, next) => {
    try {
      const { pickupCode } = collectSchema.parse(req.body ?? {});
      const reservation = await collectReservation(
        req.params.id,
        req.user!.userId,
        req.user!.role,
        pickupCode
      );
      res.json({ reservation });
    } catch (err) {
      next(err);
    }
  }
);

reservationsRouter.patch(
  "/:id/cancel",
  requireAuth,
  async (req, res, next) => {
    try {
      const reservation = await cancelReservation(
        req.params.id,
        req.user!.userId,
        req.user!.role
      );
      res.json({ reservation });
    } catch (err) {
      next(err);
    }
  }
);
