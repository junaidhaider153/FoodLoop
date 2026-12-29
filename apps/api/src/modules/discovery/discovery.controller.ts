import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { NearbyDonationsQuerySchema } from "@foodloop/contracts";
import type { z } from "zod";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { RateLimit, RateLimitGuard } from "../auth/rate-limit.guard.js";
import { DiscoveryService } from "./discovery.service.js";

@ApiTags("discovery")
@ApiBearerAuth()
@Controller("donations")
@UseGuards(AuthGuard, RateLimitGuard)
export class DiscoveryController {
  constructor(private readonly discoveryService: DiscoveryService) {}

  @Get("nearby")
  @RateLimit({ bucket: "donations_nearby", keyType: "user", limit: 60, windowSeconds: 60 })
  @ApiOperation({
    summary: "PostGIS radius search strictly over ~400m snapped public_location (verified NGO / Admin)",
  })
  nearby(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(NearbyDonationsQuerySchema))
    query: z.infer<typeof NearbyDonationsQuerySchema>
  ) {
    return this.discoveryService.findNearby(user, query);
  }
}
