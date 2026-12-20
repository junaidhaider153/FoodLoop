import crypto from "crypto";
import { Router } from "express";
import { config } from "../config";
import { runExpiry } from "../services/expiryJob";

export const cronRouter = Router();

function safeBearerMatches(header: string | undefined, secret: string): boolean {
  if (!header || !header.startsWith("Bearer ")) {
    return false;
  }
  const provided = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  if (provided.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(provided, expected);
}

cronRouter.get("/expire", async (req, res, next) => {
  try {
    const secret = (process.env.CRON_SECRET ?? config.cronSecret).trim();

    if (!secret) {
      if (config.nodeEnv === "production") {
        return res
          .status(503)
          .json({ error: "CRON_SECRET is not configured in production" });
      }
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (!safeBearerMatches(req.headers.authorization, secret)) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const result = await runExpiry();
    return res.json({
      ok: true,
      ...result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(err);
  }
});
