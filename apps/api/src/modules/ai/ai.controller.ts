import { Controller, Get, Inject, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AiFeatureStatusSchema, type AiFeatureStatus } from "@foodloop/contracts";
import type pg from "pg";
import { DATABASE_POOL } from "../../database/database.module.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { AiConfigService } from "./ai-config.service.js";

@ApiTags("ai")
@ApiBearerAuth()
@Controller("ai")
@UseGuards(AuthGuard)
export class AiController {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly aiConfig: AiConfigService
  ) {}

  @Get("status")
  @ApiOperation({
    summary: "Return Phase 4 AI assistant availability, org opt-in status, and enforced guardrails",
  })
  async getStatus(@CurrentUser() user: AuthenticatedUser): Promise<AiFeatureStatus> {
    const orgRes = await this.pool.query<{
      id: string;
      ai_assistant_opt_in: boolean;
    }>(
      `SELECT o.id, o.ai_assistant_opt_in
       FROM organizations o
       JOIN organization_members m ON m.organization_id = o.id
       WHERE m.user_id = $1 AND m.member_status = 'ACTIVE'
       ORDER BY o.created_at DESC
       LIMIT 1`,
      [user.id]
    );
    const org = orgRes.rows[0] ?? null;
    const enabled = this.aiConfig.isRuntimeEnabled();
    const orgOptedIn = org?.ai_assistant_opt_in === true;
    const effectiveEnabled =
      enabled && (!this.aiConfig.policy.requiresExplicitOrgOptIn || orgOptedIn);

    return AiFeatureStatusSchema.parse({
      enabled,
      orgOptedIn,
      effectiveEnabled,
      providerConfigured: this.aiConfig.isProviderConfigured(),
      organizationId: org?.id ?? null,
      capabilities: {
        bilingualListingDraftExtractor: this.aiConfig.policy.capabilities.bilingualListingDraftExtractor,
        expiryRiskOutreachTriage: this.aiConfig.policy.capabilities.expiryRiskOutreachTriage,
        foodSafetyCertification: false,
        allergenAbsenceGuarantee: false,
        autonomousReservationMutation: false,
      },
      guardrails: {
        allMcpToolsReadOnly: true,
        requireHumanConfirmationBeforeWrite: true,
        maxToolSteps: this.aiConfig.policy.guardrails.maxToolSteps,
        promptPiiScrubbing: true,
        fallbackOnLlmError: "deterministic_form",
      },
    });
  }
}
