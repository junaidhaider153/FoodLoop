import { rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export function createRateLimiter(options: {
  windowMs?: number;
  limit: number;
  message: string;
}) {
  return rateLimit({
    windowMs: options.windowMs ?? FIFTEEN_MINUTES_MS,
    limit: options.limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: options.message },
    skip: () => process.env.NODE_ENV === "test",
  });
}

export const authRateLimiter = createRateLimiter({
  limit: 15,
  message: "Too many authentication attempts. Please try again later.",
});

export const aiRateLimiter = createRateLimiter({
  limit: 20,
  message: "Too many AI requests. Please wait a few minutes before trying again.",
});
