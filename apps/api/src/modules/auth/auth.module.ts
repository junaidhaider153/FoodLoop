import { Global, Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthGuard, SystemRolesGuard } from "./auth.guard.js";
import { AUTH_PROVIDER } from "./auth-provider.interface.js";
import { LocalJwtAuthProvider } from "./local-jwt-auth.provider.js";
import { RateLimitGuard, RateLimiterService } from "./rate-limit.guard.js";
import { UsersController } from "./users.controller.js";

@Global()
@Module({
  controllers: [AuthController, UsersController],
  providers: [
    {
      provide: AUTH_PROVIDER,
      useClass: LocalJwtAuthProvider,
    },
    AuthGuard,
    SystemRolesGuard,
    RateLimiterService,
    RateLimitGuard,
  ],
  exports: [AUTH_PROVIDER, AuthGuard, SystemRolesGuard, RateLimiterService, RateLimitGuard],
})
export class AuthModule {}
