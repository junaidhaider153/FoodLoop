import {
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { AppException } from "../../common/app-exception.js";
import type { AuthenticatedUser } from "./auth-provider.interface.js";

export type RateLimitKeyType = "ip" | "account" | "account+ip" | "user" | "org";

export interface RateLimitRule {
  bucket: string;
  keyType: RateLimitKeyType;
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMIT_META = "foodloop:rate_limit";

export const RateLimit = (rule: RateLimitRule) => SetMetadata(RATE_LIMIT_META, rule);

interface BucketWindow {
  count: number;
  resetAtMs: number;
}

/**
 * In-memory fixed-window rate limiter for single-node MVP API (TRD NFR-02).
 * Keys authenticated traffic by user/org (not IP alone) to respect mobile carrier NAT.
 */
@Injectable()
export class RateLimiterService {
  private readonly windows = new Map<string, BucketWindow>();

  consume(key: string, limit: number, windowSeconds: number): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const existing = this.windows.get(key);
    if (!existing || existing.resetAtMs <= now) {
      this.windows.set(key, { count: 1, resetAtMs: now + windowSeconds * 1000 });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.count >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  reset(): void {
    this.windows.clear();
  }
}

interface MaybeAuthRequest extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimiter: RateLimiterService
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const rule = this.reflector.getAllAndOverride<RateLimitRule | undefined>(RATE_LIMIT_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule) return true;

    const req = context.switchToHttp().getRequest<MaybeAuthRequest>();
    const ip = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    const body = (req.body ?? {}) as Record<string, unknown>;
    const account =
      typeof body.email === "string" && body.email.trim().length > 0
        ? body.email.trim().toLowerCase()
        : "anonymous";

    let discriminator: string;
    switch (rule.keyType) {
      case "ip":
        discriminator = ip;
        break;
      case "account":
        discriminator = account;
        break;
      case "account+ip":
        discriminator = `${account}:${ip}`;
        break;
      case "user":
        discriminator = req.user?.id ?? ip;
        break;
      case "org":
        discriminator = req.user?.memberships[0]?.organizationId ?? req.user?.id ?? ip;
        break;
    }

    const key = `${rule.bucket}:${discriminator}`;
    const result = this.rateLimiter.consume(key, rule.limit, rule.windowSeconds);
    if (!result.allowed) {
      throw new AppException(429, "RATE_LIMITED", "Too many requests. Please try again later.", {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
    return true;
  }
}
