import {
  Inject,
  Injectable,
  SetMetadata,
  createParamDecorator,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { SystemRole } from "@foodloop/contracts";
import { AppException } from "../../common/app-exception.js";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import {
  AUTH_PROVIDER,
  type AuthProvider,
  type AuthenticatedUser,
} from "./auth-provider.interface.js";

export interface AuthenticatedRequest extends CorrelatedRequest {
  user?: AuthenticatedUser;
}

export const SYSTEM_ROLES_META = "foodloop:system_roles";

export const RequireSystemRoles = (...roles: SystemRole[]) =>
  SetMetadata(SYSTEM_ROLES_META, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new AppException(401, "UNAUTHORIZED", "Authentication required.");
    }
    return req.user;
  }
);

/**
 * Verifies Bearer JWT via AuthProvider AND loads current account_status + org memberships
 * directly from PostgreSQL on every request (TDD §9, ADR-024).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AUTH_PROVIDER) private readonly authProvider: AuthProvider) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.header("authorization");
    if (!header || !header.startsWith("Bearer ")) {
      throw new AppException(401, "UNAUTHORIZED", "Missing or malformed Authorization header.");
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      throw new AppException(401, "UNAUTHORIZED", "Empty Bearer token.");
    }

    const verified = await this.authProvider.verifyAccessToken(token);
    const user = await this.authProvider.loadAuthenticatedUser(verified.userId);
    if (!user) {
      throw new AppException(401, "UNAUTHORIZED", "User account no longer exists.");
    }

    if (user.accountStatus !== "ACTIVE") {
      throw new AppException(403, "FORBIDDEN", "Account is suspended or deactivated.");
    }

    req.user = user;
    return true;
  }
}

@Injectable()
export class SystemRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<SystemRole[] | undefined>(SYSTEM_ROLES_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      throw new AppException(401, "UNAUTHORIZED", "Authentication required.");
    }
    if (!required.includes(req.user.systemRole)) {
      throw new AppException(403, "FORBIDDEN", "Insufficient system privileges.");
    }
    return true;
  }
}
