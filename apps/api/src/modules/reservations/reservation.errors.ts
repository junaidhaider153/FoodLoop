import { HttpException } from "@nestjs/common";
import type { ErrorCode } from "@foodloop/contracts";

export class ReservationEngineError extends HttpException {
  readonly code: ErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    options?: { correlationId?: string; retryAfterSeconds?: number }
  ) {
    super(
      {
        error: {
          code,
          message,
          ...(options?.correlationId ? { correlationId: options.correlationId } : {}),
        },
      },
      statusCode
    );
    this.code = code;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.name = "ReservationEngineError";
  }
}

interface PgLikeError {
  code?: string;
  message?: string;
}

/**
 * Maps PostgreSQL lock/statement timeout & deadlock SQLSTATE codes to 503 RESOURCE_BUSY (TDD §2).
 * 55P03 = lock_not_available (lock_timeout)
 * 40P01 = deadlock_detected
 * 57014 = query_canceled (statement_timeout)
 */
export function mapDatabaseError(err: unknown, correlationId?: string): unknown {
  if (err instanceof ReservationEngineError) {
    return err;
  }
  const pgErr = err as PgLikeError | null;
  if (pgErr && (pgErr.code === "55P03" || pgErr.code === "40P01" || pgErr.code === "57014")) {
    return new ReservationEngineError(
      503,
      "RESOURCE_BUSY",
      "The listing is experiencing high contention. Please retry with the same Idempotency-Key.",
      { correlationId, retryAfterSeconds: 1 }
    );
  }
  return err;
}
