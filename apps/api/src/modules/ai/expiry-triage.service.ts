import { Inject, Injectable } from "@nestjs/common";
import { generateText, Output, stepCountIs } from "ai";
import {
  ExpiryRiskTriageResponseSchema,
  LlmTriageEnrichmentSchema,
  type ExpiryRiskLevel,
  type ExpiryRiskRecommendation,
  type ExpiryRiskTriageResponse,
  type QuantityUnit,
} from "@foodloop/contracts";
import type pg from "pg";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AiConfigService } from "./ai-config.service.js";
import { AiMcpToolsService } from "./ai-mcp-tools.service.js";
import { AI_MODEL_RESOLVER, type AiModelResolver } from "./ai-model.provider.js";

const LLM_TIMEOUT_MS = 12_000;

@Injectable()
export class ExpiryTriageService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly aiConfig: AiConfigService,
    private readonly mcpTools: AiMcpToolsService,
    @Inject(AI_MODEL_RESOLVER) private readonly modelResolver: AiModelResolver
  ) {}

  private computeDeterministicRecommendations(params: {
    riskLevel: ExpiryRiskLevel;
    autoAcceptVerifiedNgos: boolean;
    nearbyVerifiedNgoCount: number;
    remainingQuantity: number;
    quantityUnit: QuantityUnit;
    minutesUntilDeadline: number;
  }): { summary: string; recommendations: ExpiryRiskRecommendation[] } {
    const recommendations: ExpiryRiskRecommendation[] = [];

    if (params.riskLevel !== "LOW" && !params.autoAcceptVerifiedNgos) {
      recommendations.push({
        code: "ENABLE_AUTO_ACCEPT",
        title: "Enable Auto-Accept for Verified NGOs",
        detail:
          "Turn on auto-accept in your organization or listing settings so verified recipient organizations can lock pickup immediately without waiting for manual approval.",
      });
    }

    if (params.riskLevel === "HIGH" || params.nearbyVerifiedNgoCount < 3) {
      recommendations.push({
        code: "WIDEN_OUTREACH_RADIUS",
        title: "Widen Outreach Beyond 10 km",
        detail: `Only ${params.nearbyVerifiedNgoCount} verified recipient organization(s) were detected within 10 km. Consider sharing the listing with verified welfare partners in neighboring areas.`,
      });
    }

    if (params.riskLevel !== "LOW" && params.remainingQuantity >= 20) {
      recommendations.push({
        code: "SPLIT_BULK_QUANTITY",
        title: "Encourage Partial Pickups",
        detail: `${params.remainingQuantity} ${params.quantityUnit} remain unreserved. Partial reservations let multiple smaller NGOs collect the batch before the deadline.`,
      });
    }

    if (params.minutesUntilDeadline <= 45 && params.remainingQuantity > 0) {
      recommendations.push({
        code: "PREPARE_EARLY_HANDOVER",
        title: "Stage Handover Desk Early",
        detail: `Less than ${Math.max(1, Math.round(params.minutesUntilDeadline))} minutes remain before the collection deadline. Keep sealed containers ready for fast QR/PIN verification.`,
      });
    }

    if (recommendations.length === 0) {
      recommendations.push({
        code: "MONITOR_PICKUP_WINDOW",
        title: "Pickup Window Tracking Normally",
        detail:
          "Current reservation pace and remaining time look healthy. Keep pickup instructions accurate and watch for incoming requests.",
      });
    }

    const summary =
      params.riskLevel === "HIGH"
        ? `High expiry risk: ${params.remainingQuantity} ${params.quantityUnit} remain unreserved with ${Math.max(0, Math.round(params.minutesUntilDeadline))} min left before pickup closes.`
        : params.riskLevel === "MEDIUM"
          ? `Moderate expiry risk: ${params.remainingQuantity} ${params.quantityUnit} still available with ${Math.max(0, Math.round(params.minutesUntilDeadline))} min left.`
          : `Low expiry risk: ${params.remainingQuantity} ${params.quantityUnit} available across ${params.nearbyVerifiedNgoCount} nearby verified NGO(s).`;

    return { summary, recommendations: recommendations.slice(0, 5) };
  }

  async triageListing(
    user: AuthenticatedUser,
    donationId: string
  ): Promise<ExpiryRiskTriageResponse> {
    const donRes = await this.pool.query<{
      id: string;
      donor_organization_id: string;
      status: string;
      ai_assistant_opt_in: boolean;
    }>(
      `SELECT d.id, d.donor_organization_id, d.status, o.ai_assistant_opt_in
       FROM donations d
       JOIN organizations o ON o.id = d.donor_organization_id
       WHERE d.id = $1`,
      [donationId]
    );
    const don = donRes.rows[0];
    if (!don) {
      throw new AppException(404, "NOT_FOUND", "Donation listing not found.");
    }

    const isAdmin = user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN";
    if (!isAdmin) {
      const mem = await this.pool.query<{ id: string }>(
        `SELECT id FROM organization_members
         WHERE user_id = $1 AND organization_id = $2 AND member_status = 'ACTIVE'`,
        [user.id, don.donor_organization_id]
      );
      if ((mem.rowCount ?? 0) === 0) {
        throw new AppException(
          403,
          "FORBIDDEN",
          "You do not have permission to view expiry triage for this listing."
        );
      }
    }

    if (don.status !== "PUBLISHED") {
      throw new AppException(
        409,
        "INVALID_STATE_TRANSITION",
        "Expiry-risk triage is only available for PUBLISHED listings."
      );
    }

    const snapshot = await this.mcpTools.getListingUnclaimedSnapshot(
      don.donor_organization_id,
      donationId
    );
    if (!snapshot) {
      throw new AppException(404, "NOT_FOUND", "Donation listing snapshot not found.");
    }

    const nearby = await this.mcpTools.listNearbyVerifiedNgosSummary(
      don.donor_organization_id,
      donationId,
      10
    );
    const nearbyCount = nearby?.nearbyVerifiedNgoCount ?? 0;

    const nowMs = Date.now();
    const deadlineMs = new Date(snapshot.collectionDeadline).getTime();
    const startMs = snapshot.publishedAt
      ? new Date(snapshot.publishedAt).getTime()
      : Math.min(nowMs, deadlineMs - 60 * 60_000);
    const totalWindowMs = Math.max(60_000, deadlineMs - startMs);
    const windowElapsedRatio = Number(
      Math.max(0, Math.min(1, (nowMs - startMs) / totalWindowMs)).toFixed(3)
    );
    const unreservedRatio = Number(
      Math.max(
        0,
        Math.min(1, snapshot.remainingQuantity / Math.max(0.001, snapshot.totalQuantity))
      ).toFixed(3)
    );
    const minutesUntilDeadline = Math.round((deadlineMs - nowMs) / 60_000);

    let riskLevel: ExpiryRiskLevel = "LOW";
    if (
      (windowElapsedRatio >= 0.5 && unreservedRatio > 0.4) ||
      (minutesUntilDeadline <= 30 && snapshot.remainingQuantity > 0)
    ) {
      riskLevel = "HIGH";
    } else if (
      (windowElapsedRatio >= 0.35 && unreservedRatio >= 0.25) ||
      (minutesUntilDeadline <= 60 && snapshot.remainingQuantity > 0)
    ) {
      riskLevel = "MEDIUM";
    }

    const deterministic = this.computeDeterministicRecommendations({
      riskLevel,
      autoAcceptVerifiedNgos: snapshot.autoAcceptVerifiedNgos,
      nearbyVerifiedNgoCount: nearbyCount,
      remainingQuantity: snapshot.remainingQuantity,
      quantityUnit: snapshot.quantityUnit as QuantityUnit,
      minutesUntilDeadline,
    });

    let finalSummary = deterministic.summary;
    let finalRecommendations = deterministic.recommendations;
    let source: "llm_enriched" | "deterministic" = "deterministic";

    const canUseLlm =
      this.aiConfig.isRuntimeEnabled() &&
      (!this.aiConfig.policy.requiresExplicitOrgOptIn || don.ai_assistant_opt_in);
    const model = canUseLlm ? this.modelResolver.getLanguageModel() : null;

    if (model) {
      try {
        const result = await generateText({
          model,
          tools: this.mcpTools.createScopedToolSet(don.donor_organization_id),
          stopWhen: stepCountIs(this.aiConfig.policy.guardrails.maxToolSteps),
          output: Output.object({ schema: LlmTriageEnrichmentSchema }),
          abortSignal: AbortSignal.timeout(LLM_TIMEOUT_MS),
          system: [
            "You are FoodLoop's read-only Expiry-Risk Outreach Triage assistant for Punjab, Pakistan.",
            "Give concise, practical outreach recommendations to help a verified Food Donor avoid surplus food going unclaimed before the pickup deadline.",
            "NEVER certify food safety, edibility, or PFA compliance. NEVER claim you modified any listing or sent any notifications automatically.",
          ].join(" "),
          prompt: JSON.stringify({
            donationId,
            categoryId: snapshot.categoryId,
            riskLevel,
            windowElapsedRatio,
            unreservedRatio,
            remainingQuantity: snapshot.remainingQuantity,
            quantityUnit: snapshot.quantityUnit,
            minutesUntilDeadline,
            autoAcceptVerifiedNgos: snapshot.autoAcceptVerifiedNgos,
            nearbyVerifiedNgoCount: nearbyCount,
            areaPublicLabel: snapshot.areaPublicLabel,
            city: snapshot.city,
          }),
        });

        finalSummary = result.output.summary;
        finalRecommendations = result.output.recommendations;
        source = "llm_enriched";
      } catch {
        // Mandatory graceful fallback to deterministic Stage 1 recommendations (ADR-012)
        source = "deterministic";
      }
    }

    return ExpiryRiskTriageResponseSchema.parse({
      donationId,
      riskLevel,
      windowElapsedRatio,
      unreservedRatio,
      remainingQuantity: snapshot.remainingQuantity,
      quantityUnit: snapshot.quantityUnit,
      minutesUntilDeadline,
      nearbyVerifiedNgoCount: nearbyCount,
      recommendations: finalRecommendations,
      summary: finalSummary,
      source,
      requiresHumanConfirmation: true,
      foodSafetyCertified: false,
    });
  }
}
