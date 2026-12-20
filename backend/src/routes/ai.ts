import { Router } from "express";
import { z } from "zod";
import { ROLES } from "../lib/statuses";
import { requireAuth, requireRole } from "../middleware/auth";
import { aiRateLimiter } from "../middleware/rateLimit";
import { parseListing } from "../services/aiService";

export const aiRouter = Router();

const parseSchema = z.object({
  text: z.string().trim().min(3, "Please enter a short description").max(1000),
});

aiRouter.post(
  "/parse-listing",
  aiRateLimiter,
  requireAuth,
  requireRole(ROLES.DONOR),
  async (req, res, next) => {
    try {
      const { text } = parseSchema.parse(req.body);
      const parsed = await parseListing(text);
      res.json(parsed);
    } catch (err) {
      next(err);
    }
  }
);
