import { HttpException } from "@nestjs/common";
import type { ErrorCode } from "@foodloop/contracts";

export class AppException extends HttpException {
  readonly code: ErrorCode;
  readonly retryAfterSeconds?: number;
  readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    options?: {
      correlationId?: string;
      retryAfterSeconds?: number;
      details?: Record<string, unknown>;
    }
  ) {
    super(
      {
        error: {
          code,
          message,
          ...(options?.correlationId ? { correlationId: options.correlationId } : {}),
          ...(options?.details ? { details: options.details } : {}),
        },
      },
      statusCode
    );
    this.code = code;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.details = options?.details;
    this.name = "AppException";
  }
}
