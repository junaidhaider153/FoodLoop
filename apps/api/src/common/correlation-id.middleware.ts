import { randomUUID } from "node:crypto";
import type { NextFunction, Response } from "express";
import type { CorrelatedRequest } from "./api-exception.filter.js";

export function correlationIdMiddleware(
  req: CorrelatedRequest,
  res: Response,
  next: NextFunction
): void {
  const incoming = req.header("x-request-id")?.trim();
  const correlationId =
    incoming && incoming.length <= 128 ? incoming : `req_${randomUUID().replace(/-/g, "")}`;
  req.correlationId = correlationId;
  res.setHeader("X-Request-Id", correlationId);
  next();
}
