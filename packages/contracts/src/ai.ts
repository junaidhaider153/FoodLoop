import { z } from "zod";
import {
  FoodCategoryIdSchema,
  QuantityUnitSchema,
  StorageConditionSchema,
} from "./enums.js";

export const UpdateOrganizationSettingsBodySchema = z
  .object({
    aiAssistantOptIn: z.boolean().optional(),
    autoAcceptVerifiedNgos: z.boolean().optional(),
    whatsappWebhookUrl: z
      .string()
      .trim()
      .url()
      .max(500)
      .refine(
        (u) =>
          u.startsWith("https://") ||
          u.startsWith("http://127.0.0.1") ||
          u.startsWith("http://localhost"),
        { message: "Webhook URL must use HTTPS (or localhost for local development)" }
      )
      .nullable()
      .optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one setting must be provided",
  });

export const AiFeatureStatusSchema = z.object({
  enabled: z.boolean(),
  orgOptedIn: z.boolean(),
  effectiveEnabled: z.boolean(),
  providerConfigured: z.boolean(),
  organizationId: z.string().uuid().nullable(),
  capabilities: z.object({
    bilingualListingDraftExtractor: z.boolean(),
    expiryRiskOutreachTriage: z.boolean(),
    foodSafetyCertification: z.literal(false),
    allergenAbsenceGuarantee: z.literal(false),
    autonomousReservationMutation: z.literal(false),
  }),
  guardrails: z.object({
    allMcpToolsReadOnly: z.literal(true),
    requireHumanConfirmationBeforeWrite: z.literal(true),
    maxToolSteps: z.number().int().min(1).max(3),
    promptPiiScrubbing: z.literal(true),
    fallbackOnLlmError: z.literal("deterministic_form"),
  }),
});
export type AiFeatureStatus = z.infer<typeof AiFeatureStatusSchema>;

export const ExtractListingDraftBodySchema = z
  .object({
    rawText: z.string().trim().min(3).max(1500),
    localeHint: z.enum(["auto", "en", "ur", "roman-ur"]).default("auto"),
  })
  .strict();
export type ExtractListingDraftBody = z.infer<typeof ExtractListingDraftBodySchema>;

export const ExtractedListingDraftFieldsSchema = z.object({
  title: z.string().trim().min(3).max(140).nullable(),
  categoryId: FoodCategoryIdSchema.nullable(),
  totalQuantity: z.number().positive().max(100000).nullable(),
  quantityUnit: QuantityUnitSchema.nullable(),
  storageCondition: StorageConditionSchema.nullable(),
  packagingCondition: z.string().trim().min(2).max(200).nullable(),
  ingredientsSummary: z.string().trim().max(500).nullable(),
  allergens: z.array(z.string().trim().min(1).max(60)).max(20),
  suggestedDeadlineMinutes: z.number().int().min(15).max(1440).nullable(),
  description: z.string().trim().max(1000).nullable(),
});
export type ExtractedListingDraftFields = z.infer<typeof ExtractedListingDraftFieldsSchema>;

export const ExtractedListingDraftResponseSchema = z.object({
  draft: ExtractedListingDraftFieldsSchema,
  uncertainFields: z.array(z.string()),
  warnings: z.array(z.string()),
  source: z.enum(["llm", "deterministic_fallback"]),
  piiScrubbedCount: z.number().int().min(0),
  requiresHumanReview: z.literal(true),
  foodSafetyCertified: z.literal(false),
});
export type ExtractedListingDraftResponse = z.infer<typeof ExtractedListingDraftResponseSchema>;

export const ExpiryRiskLevelSchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type ExpiryRiskLevel = z.infer<typeof ExpiryRiskLevelSchema>;

export const ExpiryRiskRecommendationSchema = z.object({
  code: z.enum([
    "ENABLE_AUTO_ACCEPT",
    "WIDEN_OUTREACH_RADIUS",
    "SPLIT_BULK_QUANTITY",
    "PREPARE_EARLY_HANDOVER",
    "MONITOR_PICKUP_WINDOW",
  ]),
  title: z.string().trim().min(3).max(140),
  detail: z.string().trim().min(5).max(500),
});
export type ExpiryRiskRecommendation = z.infer<typeof ExpiryRiskRecommendationSchema>;

export const LlmTriageEnrichmentSchema = z.object({
  summary: z.string().trim().min(5).max(600),
  recommendations: z.array(ExpiryRiskRecommendationSchema).min(1).max(4),
});
export type LlmTriageEnrichment = z.infer<typeof LlmTriageEnrichmentSchema>;

export const ExpiryRiskTriageResponseSchema = z.object({
  donationId: z.string().uuid(),
  riskLevel: ExpiryRiskLevelSchema,
  windowElapsedRatio: z.number().min(0).max(1),
  unreservedRatio: z.number().min(0).max(1),
  remainingQuantity: z.number().min(0),
  quantityUnit: QuantityUnitSchema,
  minutesUntilDeadline: z.number(),
  nearbyVerifiedNgoCount: z.number().int().min(0),
  recommendations: z.array(ExpiryRiskRecommendationSchema).min(1).max(5),
  summary: z.string().trim().min(5).max(600),
  source: z.enum(["llm_enriched", "deterministic"]),
  requiresHumanConfirmation: z.literal(true),
  foodSafetyCertified: z.literal(false),
});
export type ExpiryRiskTriageResponse = z.infer<typeof ExpiryRiskTriageResponseSchema>;
