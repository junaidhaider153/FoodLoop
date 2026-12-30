import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  AiFeatureStatusSchema,
  ExtractListingDraftBodySchema,
  type AiFeatureStatus,
  type ExpiryRiskTriageResponse,
  type ExtractListingDraftBody,
  type ExtractedListingDraftResponse,
} from "@foodloop/contracts";
import type pg from "pg";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { RateLimit, RateLimitGuard } from "../auth/rate-limit.guard.js";
import { AiConfigService } from "./ai-config.service.js";
import { DraftExtractorService } from "./draft-extractor.service.js";
import { ExpiryTriageService } from "./expiry-triage.service.js";

@ApiTags("ai")
@ApiBearerAuth()
@Controller("ai")
@UseGuards(AuthGuard, RateLimitGuard)
export class AiController {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly aiConfig: AiConfigService,
    private readonly draftExtractor: DraftExtractorService,
    private readonly expiryTriage: ExpiryTriageService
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

  @Post("extract-listing-draft")
  @HttpCode(HttpStatus.OK)
  @RateLimit({ bucket: "ai_extract_draft", keyType: "user", limit: 15, windowSeconds: 60 })
  @ApiOperation({
    summary:
      "Opt-in Urdu / Roman Urdu / English listing draft extractor (unsaved draft JSON only; mandatory human review)",
  })
  extractListingDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ExtractListingDraftBodySchema)) body: ExtractListingDraftBody
  ): Promise<ExtractedListingDraftResponse> {
    return this.draftExtractor.extractDraft(user, body);
  }

  @Get("listings/:id/triage")
  @RateLimit({ bucket: "ai_expiry_triage", keyType: "user", limit: 30, windowSeconds: 60 })
  @ApiOperation({
    summary:
      "Deterministic + optional LLM expiry-risk outreach triage for a published donor listing (read-only)",
  })
  getListingExpiryTriage(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) donationId: string
  ): Promise<ExpiryRiskTriageResponse> {
    return this.expiryTriage.triageListing(user, donationId);
  }
}
