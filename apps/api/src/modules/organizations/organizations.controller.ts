import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  CreateOrganizationBodySchema,
  UpdateOrganizationBodySchema,
  UpdateOrganizationSettingsBodySchema,
} from "@foodloop/contracts";
import type { z } from "zod";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { OrganizationsService } from "./organizations.service.js";

@ApiTags("organizations")
@ApiBearerAuth()
@Controller("organizations")
@UseGuards(AuthGuard)
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create new donor or recipient organization application" })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateOrganizationBodySchema))
    body: z.infer<typeof CreateOrganizationBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.organizationsService.create(user, body, req.correlationId);
  }

  @Get("me")
  @ApiOperation({ summary: "Get own organizations, status, rejection reason, and primary location" })
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getMine(user);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get organization profile (redacts private fields for outsiders)" })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.organizationsService.getById(user, id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update organization contact/location (identity fields pre-review only)" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateOrganizationBodySchema))
    body: z.infer<typeof UpdateOrganizationBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.organizationsService.update(user, id, body, req.correlationId);
  }

  @Patch(":id/settings")
  @ApiOperation({ summary: "Update organization operational settings (AI opt-in, auto-accept, webhook)" })
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateOrganizationSettingsBodySchema))
    body: z.infer<typeof UpdateOrganizationSettingsBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.organizationsService.updateSettings(user, id, body, req.correlationId);
  }
}
