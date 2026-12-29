import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import {
  ForgotPasswordBodySchema,
  LoginBodySchema,
  RegisterBodySchema,
  ResetPasswordBodySchema,
  VerifyEmailBodySchema,
} from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { getWebOrigin } from "../../common/config.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import { AUTH_PROVIDER, type AuthProvider } from "./auth-provider.interface.js";
import { RateLimit, RateLimitGuard } from "./rate-limit.guard.js";

export const REFRESH_COOKIE_NAME = "foodloop_refresh";
const REFRESH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/v1/auth",
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/v1/auth",
  });
}

/**
 * Verifies Origin equals WEB_ORIGIN on cookie-authenticated session mutations (TRD NFR-02).
 */
function assertTrustedOrigin(req: CorrelatedRequest): void {
  const origin = req.header("origin")?.trim().replace(/\/$/, "");
  const allowedOrigin = getWebOrigin();
  if (origin && origin !== allowedOrigin) {
    throw new AppException(403, "FORBIDDEN", "Untrusted request Origin.");
  }
  if (!origin && process.env.NODE_ENV === "production") {
    throw new AppException(403, "FORBIDDEN", "Missing Origin header.");
  }
}

function readRefreshCookie(req: CorrelatedRequest): string | undefined {
  const cookies = (req as CorrelatedRequest & { cookies?: Record<string, unknown> }).cookies;
  const val = cookies?.[REFRESH_COOKIE_NAME];
  return typeof val === "string" && val.length > 0 ? val : undefined;
}

@ApiTags("auth")
@Controller("auth")
@UseGuards(RateLimitGuard)
export class AuthController {
  constructor(@Inject(AUTH_PROVIDER) private readonly authProvider: AuthProvider) {}

  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ bucket: "auth_register", keyType: "ip", limit: 5, windowSeconds: 3600 })
  @ApiOperation({ summary: "Register a new user profile (local_jwt)" })
  async register(
    @Body(new ZodValidationPipe(RegisterBodySchema)) body: z.infer<typeof RegisterBodySchema>,
    @Req() req: CorrelatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    const session = await this.authProvider.register({
      ...body,
      correlationId: req.correlationId,
    });
    setRefreshCookie(res, session.refreshToken);
    return {
      accessToken: session.accessToken,
      user: session.user,
    };
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @RateLimit({ bucket: "auth_login", keyType: "account+ip", limit: 5, windowSeconds: 60 })
  @ApiOperation({ summary: "Authenticate with email and password" })
  async login(
    @Body(new ZodValidationPipe(LoginBodySchema)) body: z.infer<typeof LoginBodySchema>,
    @Req() req: CorrelatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    const session = await this.authProvider.login({
      ...body,
      correlationId: req.correlationId,
    });
    setRefreshCookie(res, session.refreshToken);
    return {
      accessToken: session.accessToken,
      user: session.user,
    };
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Rotate refresh token cookie and issue new access token" })
  async refresh(
    @Req() req: CorrelatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    assertTrustedOrigin(req);
    const rawRefresh = readRefreshCookie(req);
    if (!rawRefresh) {
      throw new AppException(401, "UNAUTHORIZED", "Missing refresh cookie.");
    }
    try {
      const session = await this.authProvider.refresh(rawRefresh, req.correlationId);
      setRefreshCookie(res, session.refreshToken);
      return {
        accessToken: session.accessToken,
        user: session.user,
      };
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  }

  @Post("logout")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Revoke refresh token cookie and clear session" })
  async logout(
    @Req() req: CorrelatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    assertTrustedOrigin(req);
    const rawRefresh = readRefreshCookie(req);
    await this.authProvider.logout(rawRefresh, req.correlationId);
    clearRefreshCookie(res);
    return { loggedOut: true };
  }

  @Post("password/forgot")
  @HttpCode(HttpStatus.OK)
  @RateLimit({ bucket: "auth_forgot", keyType: "account", limit: 3, windowSeconds: 3600 })
  @ApiOperation({ summary: "Request a single-use password reset link" })
  async forgotPassword(
    @Body(new ZodValidationPipe(ForgotPasswordBodySchema))
    body: z.infer<typeof ForgotPasswordBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    await this.authProvider.forgotPassword(body.email, req.correlationId);
    return { accepted: true };
  }

  @Post("password/reset")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Complete password reset and revoke all active sessions" })
  async resetPassword(
    @Body(new ZodValidationPipe(ResetPasswordBodySchema))
    body: z.infer<typeof ResetPasswordBodySchema>,
    @Req() req: CorrelatedRequest,
    @Res({ passthrough: true }) res: Response
  ) {
    await this.authProvider.resetPassword(body.token, body.newPassword, req.correlationId);
    clearRefreshCookie(res);
    return { reset: true };
  }

  @Post("email/verify")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Verify email address with single-use token" })
  async verifyEmail(
    @Body(new ZodValidationPipe(VerifyEmailBodySchema))
    body: z.infer<typeof VerifyEmailBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    await this.authProvider.verifyEmail(body.token, req.correlationId);
    return { verified: true };
  }
}
