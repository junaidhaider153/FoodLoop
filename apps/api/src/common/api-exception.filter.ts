import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { ErrorCode } from "@foodloop/contracts";
import { AppException } from "./app-exception.js";
import { ReservationEngineError } from "../modules/reservations/reservation.errors.js";

export interface CorrelatedRequest extends Request {
  correlationId?: string;
}

function defaultCodeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return "VALIDATION_ERROR";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "INVALID_STATE_TRANSITION";
    case 422:
      return "VALIDATION_ERROR";
    case 429:
      return "RATE_LIMITED";
    case 503:
      return "RESOURCE_BUSY";
    default:
      return "INTERNAL_ERROR";
  }
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<CorrelatedRequest>();
    const correlationId = req.correlationId;

    if (exception instanceof AppException) {
      if (exception.retryAfterSeconds !== undefined) {
        res.setHeader("Retry-After", String(exception.retryAfterSeconds));
      }
      res.status(exception.getStatus()).json({
        error: {
          code: exception.code,
          message: exception.message,
          ...(correlationId ? { correlationId } : {}),
          ...(exception.details ? { details: exception.details } : {}),
        },
      });
      return;
    }

    if (exception instanceof ReservationEngineError) {
      if (exception.retryAfterSeconds !== undefined) {
        res.setHeader("Retry-After", String(exception.retryAfterSeconds));
      }
      res.status(exception.getStatus()).json({
        error: {
          code: exception.code,
          message: exception.message,
          ...(correlationId ? { correlationId } : {}),
        },
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      if (
        typeof raw === "object" &&
        raw !== null &&
        "error" in raw &&
        typeof (raw as { error?: unknown }).error === "object"
      ) {
        const inner = (raw as { error: Record<string, unknown> }).error;
        res.status(status).json({
          error: {
            code: typeof inner.code === "string" ? inner.code : defaultCodeForStatus(status),
            message: typeof inner.message === "string" ? inner.message : exception.message,
            ...(correlationId ? { correlationId } : {}),
          },
        });
        return;
      }

      const msg =
        typeof raw === "string"
          ? raw
          : typeof raw === "object" && raw !== null && "message" in raw
            ? String((raw as { message: unknown }).message)
            : exception.message;

      res.status(status).json({
        error: {
          code: defaultCodeForStatus(status),
          message: msg,
          ...(correlationId ? { correlationId } : {}),
        },
      });
      return;
    }

    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred.",
        ...(correlationId ? { correlationId } : {}),
      },
    });
  }
}
