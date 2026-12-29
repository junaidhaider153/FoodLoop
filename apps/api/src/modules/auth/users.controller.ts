import { Body, Controller, Get, Inject, Patch, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UpdateMeBodySchema } from "@foodloop/contracts";
import type { z } from "zod";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import {
  AUTH_PROVIDER,
  type AuthProvider,
  type AuthenticatedUser,
} from "./auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "./auth.guard.js";

@ApiTags("users")
@ApiBearerAuth()
@Controller("users")
@UseGuards(AuthGuard)
export class UsersController {
  constructor(@Inject(AUTH_PROVIDER) private readonly authProvider: AuthProvider) {}

  @Get("me")
  @ApiOperation({ summary: "Get current authenticated user profile and active org memberships" })
  getMe(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Patch("me")
  @ApiOperation({ summary: "Update allowed profile fields (fullName, phone, preferredLocale)" })
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(UpdateMeBodySchema)) body: z.infer<typeof UpdateMeBodySchema>
  ): Promise<AuthenticatedUser> {
    return this.authProvider.updateProfile(user.id, body);
  }
}
