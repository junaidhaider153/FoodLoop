import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AdminVerifyOrganizationBodySchema } from "@foodloop/contracts";
import type { z } from "zod";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import {
  AuthGuard,
  CurrentUser,
  RequireSystemRoles,
  SystemRolesGuard,
} from "../auth/auth.guard.js";
import { AdminVerificationService } from "./admin-verification.service.js";

function parsePositiveInt(val: string | undefined, fallback: number, max: number): number {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin")
@UseGuards(AuthGuard, SystemRolesGuard)
@RequireSystemRoles("ADMIN", "SUPER_ADMIN")
export class AdminVerificationController {
  constructor(private readonly adminService: AdminVerificationService) {}

  @Get("organizations")
  @ApiOperation({ summary: "List organizations in the admin verification review queue" })
  listOrganizations(
    @Query("status") status?: string,
    @Query("type") type?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.adminService.listOrganizationsQueue({
      status,
      type,
      page: parsePositiveInt(page, 1, 1000),
      pageSize: parsePositiveInt(pageSize, 20, 50),
    });
  }

  @Get("documents/:docId/signed-url")
  @ApiOperation({ summary: "Issue an audited <=5-minute signed URL for a private verification document" })
  getDocumentSignedUrl(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("docId", new ParseUUIDPipe()) docId: string,
    @Req() req: CorrelatedRequest
  ) {
    return this.adminService.getAuditedDocumentSignedUrl(admin, docId, req.correlationId);
  }

  @Patch("organizations/:id/verification")
  @ApiOperation({ summary: "Approve, reject, or suspend an organization (NACTA/PCC/doc checks + TDD §9 cascade)" })
  decideVerification(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(AdminVerifyOrganizationBodySchema))
    body: z.infer<typeof AdminVerifyOrganizationBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.adminService.decideVerification(admin, id, body, req.correlationId);
  }

  @Get("audit-logs")
  @ApiOperation({ summary: "Query the append-only platform audit trail" })
  listAuditLogs(
    @Query("entityType") entityType?: string,
    @Query("entityId") entityId?: string,
    @Query("action") action?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.adminService.listAuditLogs({
      entityType,
      entityId,
      action,
      page: parsePositiveInt(page, 1, 1000),
      pageSize: parsePositiveInt(pageSize, 20, 100),
    });
  }
}
