import { Inject, Injectable } from "@nestjs/common";
import { generateText, Output } from "ai";
import {
  ExtractedListingDraftFieldsSchema,
  ExtractedListingDraftResponseSchema,
  type ExtractListingDraftBody,
  type ExtractedListingDraftFields,
  type ExtractedListingDraftResponse,
  type FoodCategoryId,
  type QuantityUnit,
  type StorageCondition,
} from "@foodloop/contracts";
import type pg from "pg";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AiConfigService } from "./ai-config.service.js";
import { AI_MODEL_RESOLVER, type AiModelResolver } from "./ai-model.provider.js";
import { scrubPromptPii } from "./pii-scrubber.js";

const LLM_TIMEOUT_MS = 12_000;

function normalizeUrduDigits(text: string): string {
  const urduDigits = "۰۱۲۳۴۵۶۷۸۹";
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  return text
    .replace(/[۰-۹]/g, (d) => String(urduDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)));
}

function detectCategory(lower: string): FoodCategoryId | null {
  if (/(biryani|pulao|karahi|qorma|korma|nihari|haleem|daal|dal|curry|salan|rice|chicken|mutton|cooked|meal|lunch|dinner|بریانی|پلاؤ|کڑاہی|قورمہ|نہاری|حلیم|دال|سالن|کھانا|چاول)/i.test(lower)) {
    return "COOKED_MEALS";
  }
  if (/(mithai|gulab jamun|barfi|jalebi|ladoo|halwa|sweet|confection|مٹھائی|گلاب جامن|برفی|جلیبی|لڈو|حلوہ)/i.test(lower)) {
    return "SWEETS_CONFECTIONERY";
  }
  if (/(milk|doodh|dahi|yogurt|curd|paneer|lassi|cheese|cream|butter|dairy|دودھ|دہی|پنیر|لسی|مکھن)/i.test(lower)) {
    return "DAIRY_PRODUCTS";
  }
  if (/(double\s+roti|ڈبل\s+روٹی|bread|bun|cake|pastry|croissant|rusk|biscuit|bakery|muffin|sandwich|کیک|بسکٹ|بیکری|سینڈوچ)/i.test(lower)) {
    return "BAKERY_FINISHED";
  }
  if (/(samosa|roll|paratha|naan|roti|chapati|dough|pizza base|پراٹھا|نان|روٹی|سموسہ|آٹا گوندھا)/i.test(lower)) {
    return "DOUGH_BASED";
  }
  if (/(fruit|vegetable|sabzi|apple|mango|banana|onion|tomato|potato|produce|salad|سبزی|پھل|آم|کیلا|سیب|آلو|پیاز)/i.test(lower)) {
    return "FRESH_PRODUCE";
  }
  if (/(flour|atta|aata|sugar|cheeni|lentil|oil|grocery|dry ration|packet|canned|آٹا|چینی|تیل|راشن|خشک)/i.test(lower)) {
    return "PACKAGED_GROCERY";
  }
  return null;
}

function detectQuantityAndUnit(normalized: string): {
  quantity: number | null;
  unit: QuantityUnit | null;
} {
  const unitPatterns: Array<{ unit: QuantityUnit; regex: RegExp }> = [
    { unit: "kg", regex: /(\d+(?:\.\d{1,3})?)\s*(?:kg|kgs|kilo|kilos|kilogram|kilograms|کلو|کلوگرام)\b/i },
    { unit: "litre", regex: /(\d+(?:\.\d{1,3})?)\s*(?:litre|litres|liter|liters|ltr|ltrs|l\b|لیٹر|لٹر)/i },
    { unit: "tray", regex: /(\d+(?:\.\d{1,3})?)\s*(?:tray|trays|platter|platters|daig|deg|ٹرے|دیگ)/i },
    { unit: "box", regex: /(\d+(?:\.\d{1,3})?)\s*(?:box|boxes|dabba|dabbe|dabbi|carton|cartons|ڈبہ|ڈبے)/i },
    { unit: "pack", regex: /(\d+(?:\.\d{1,3})?)\s*(?:pack|packs|packet|packets|bag|bags|loaf|loaves|پیکٹ|تھیلے)/i },
    { unit: "portion", regex: /(\d+(?:\.\d{1,3})?)\s*(?:portion|portions|plate|plates|meal|meals|serving|servings|person|people|log|پلیٹ|پلیٹیں|افراد|خوراک|پیس)/i },
  ];

  for (const { unit, regex } of unitPatterns) {
    const match = normalized.match(regex);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 100_000) {
        const qty = ["kg", "litre"].includes(unit) ? parsed : Math.max(1, Math.round(parsed));
        return { quantity: qty, unit };
      }
    }
  }

  // Fallback bare number without explicit unit
  const bareNum = normalized.match(/\b(\d+(?:\.\d{1,2})?)\b/);
  if (bareNum?.[1]) {
    const parsed = Number(bareNum[1]);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 100_000) {
      return { quantity: parsed, unit: null };
    }
  }

  return { quantity: null, unit: null };
}

function detectStorageCondition(lower: string): StorageCondition | null {
  if (/(frozen|freezer|deep freeze|جما ہوا|فریزر)/i.test(lower)) {
    return "FROZEN_BELOW_MINUS_18C";
  }
  if (/(chilled|cold|fridge|refrigerat|thanda|thandi|ٹھنڈا|ٹھنڈی|فریج)/i.test(lower)) {
    return "CHILLED_0_TO_5C";
  }
  if (/(hot|warm|garam|garm|freshly cooked|گرم|تازہ پکا)/i.test(lower)) {
    return "HOT_HELD_ABOVE_60C";
  }
  if (/(ambient|room temp|dry|shelf|بیکری|خشک|کمرے کے درجہ حرارت)/i.test(lower)) {
    return "AMBIENT";
  }
  return null;
}

function detectPackaging(lower: string): string | null {
  if (/(foil|aluminium|aluminum|فوائل)/i.test(lower)) return "Sealed foil trays";
  if (/(sealed box|cardboard box|carton|dabba|dabbe|ڈبے|ڈبہ)/i.test(lower)) return "Sealed food boxes";
  if (/(sealed pack|packet|zip|wrapped|پیکٹ|پیک)/i.test(lower)) return "Sealed food-grade packs";
  if (/(container|bucket|can|drum|کنٹینر)/i.test(lower)) return "Closed food-grade containers";
  return null;
}

function detectDeadlineMinutes(normalized: string): number | null {
  const hrMatch = normalized.match(/(?:in|within|for|next|tak)?\s*(\d+(?:\.\d)?)\s*(?:hour|hours|hr|hrs|ghanta|ghante|ghantay|گھنٹے|گھنٹہ)/i);
  if (hrMatch?.[1]) {
    const mins = Math.round(Number(hrMatch[1]) * 60);
    if (mins >= 15 && mins <= 1440) return mins;
  }
  const minMatch = normalized.match(/(\d+)\s*(?:min|mins|minute|minutes|منٹ)/i);
  if (minMatch?.[1]) {
    const mins = Number(minMatch[1]);
    if (mins >= 15 && mins <= 1440) return mins;
  }
  return null;
}

function detectAllergens(lower: string): { allergens: string[]; claimedAllergenFree: boolean } {
  const claimedAllergenFree =
    /(?:no\s+nuts|nut[\s-]?free|nuts\s+nahi|allergen[\s-]?free|dairy[\s-]?free|gluten[\s-]?free|نٹس نہیں|الرجی فری)/i.test(
      lower
    );

  const found = new Set<string>();
  if (/(milk|doodh|dahi|yogurt|paneer|cheese|cream|butter|ghee|lassi|dairy|دودھ|دہی|پنیر|مکھن|گھی)/i.test(lower)) {
    found.add("dairy");
  }
  if (/(bread|naan|roti|paratha|wheat|flour|atta|aata|maida|cake|biscuit|croissant|samosa|gluten|روٹی|نان|آٹا|کیک|بسکٹ)/i.test(lower)) {
    found.add("gluten");
  }
  if (/(egg|eggs|anda|anday|انڈا|انڈے)/i.test(lower)) {
    found.add("eggs");
  }
  if (
    !/(?:no\s+nuts|nut[\s-]?free|nuts\s+nahi|نٹس نہیں)/i.test(lower) &&
    /(peanut|almond|pistachio|cashew|walnut|badam|pista|kaju|nuts|بادام|پستہ|کاجو)/i.test(lower)
  ) {
    found.add("nuts");
  }

  return { allergens: Array.from(found), claimedAllergenFree };
}

function buildCleanTitle(scrubbedText: string, categoryId: FoodCategoryId | null): string | null {
  const cleaned = scrubbedText
    .replace(/\[REDACTED_[A-Z_]+\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length < 3) return null;
  const firstClause = cleaned.split(/[,.;\n،۔]/)[0]?.trim() ?? cleaned;
  const candidate = firstClause.length >= 3 ? firstClause : cleaned;
  const title = candidate.slice(0, 100).trim();
  if (title.length >= 3) return title;

  const fallbackNames: Record<FoodCategoryId, string> = {
    COOKED_MEALS: "Surplus Cooked Meals",
    BAKERY_FINISHED: "Surplus Bakery Items",
    DOUGH_BASED: "Surplus Dough-Based Items",
    DAIRY_PRODUCTS: "Surplus Dairy Products",
    SWEETS_CONFECTIONERY: "Surplus Sweets",
    PACKAGED_GROCERY: "Surplus Packaged Grocery",
    FRESH_PRODUCE: "Surplus Fresh Produce",
  };
  return categoryId ? fallbackNames[categoryId] : null;
}

export function parseDeterministicBilingualDraft(
  scrubbedText: string
): ExtractedListingDraftResponse {
  const normalized = normalizeUrduDigits(scrubbedText);
  const lower = normalized.toLowerCase();

  const categoryId = detectCategory(lower);
  const { quantity, unit } = detectQuantityAndUnit(normalized);
  const storageCondition = detectStorageCondition(lower);
  const packagingCondition = detectPackaging(lower);
  const suggestedDeadlineMinutes = detectDeadlineMinutes(normalized);
  const { allergens, claimedAllergenFree } = detectAllergens(lower);
  const title = buildCleanTitle(scrubbedText, categoryId);

  const draft: ExtractedListingDraftFields = {
    title,
    categoryId,
    totalQuantity: quantity,
    quantityUnit: unit,
    storageCondition,
    packagingCondition,
    ingredientsSummary: null,
    allergens,
    suggestedDeadlineMinutes,
    description: null,
  };

  return applySafetyGuardrails(draft, scrubbedText, 0, "deterministic_fallback", claimedAllergenFree);
}

function applySafetyGuardrails(
  rawDraft: ExtractedListingDraftFields,
  scrubbedText: string,
  piiScrubbedCount: number,
  source: "llm" | "deterministic_fallback",
  claimedAllergenFreeOverride?: boolean
): ExtractedListingDraftResponse {
  const lower = scrubbedText.toLowerCase();
  const claimedAllergenFree =
    claimedAllergenFreeOverride ??
    /(?:no\s+nuts|nut[\s-]?free|nuts\s+nahi|allergen[\s-]?free|dairy[\s-]?free|gluten[\s-]?free|نٹس نہیں|الرجی فری)/i.test(
      lower
    );

  // Enforce integer quantities for counted units matching CreateDonationBodySchema
  let normalizedQty = rawDraft.totalQuantity;
  if (
    normalizedQty !== null &&
    rawDraft.quantityUnit !== null &&
    !["kg", "litre"].includes(rawDraft.quantityUnit)
  ) {
    normalizedQty = Math.max(1, Math.round(normalizedQty));
  }

  const draft: ExtractedListingDraftFields = {
    ...rawDraft,
    totalQuantity: normalizedQty,
  };

  // Always flag preparedAt & foodExpiryAt for human confirmation; also flag missing/ambiguous fields
  const uncertain = new Set<string>(["preparedAt", "foodExpiryAt"]);
  if (!draft.title) uncertain.add("title");
  if (!draft.categoryId) uncertain.add("categoryId");
  if (draft.totalQuantity === null) uncertain.add("totalQuantity");
  if (!draft.quantityUnit) uncertain.add("quantityUnit");
  if (!draft.storageCondition) uncertain.add("storageCondition");
  if (!draft.packagingCondition) uncertain.add("packagingCondition");
  if (draft.suggestedDeadlineMinutes === null) uncertain.add("collectionDeadline");
  if (draft.allergens.length === 0 || claimedAllergenFree) uncertain.add("allergens");

  const warnings: string[] = [];
  if (claimedAllergenFree) {
    warnings.push(
      "AI cannot guarantee allergen absence — donor must explicitly review and confirm all allergens."
    );
  }
  if (/(safe|edible|fresh|taza|100%|pfa|halal|تازہ|محفوظ)/i.test(lower)) {
    warnings.push(
      "FoodLoop AI never certifies food safety, edibility, or PFA compliance — manual donor attestation is required."
    );
  }
  if (piiScrubbedCount > 0) {
    warnings.push(
      `Scrubbed ${piiScrubbedCount} personal identifier(s) before extraction (PECA data minimization).`
    );
  }

  return ExtractedListingDraftResponseSchema.parse({
    draft,
    uncertainFields: Array.from(uncertain),
    warnings,
    source,
    piiScrubbedCount,
    requiresHumanReview: true,
    foodSafetyCertified: false,
  });
}

@Injectable()
export class DraftExtractorService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly aiConfig: AiConfigService,
    @Inject(AI_MODEL_RESOLVER) private readonly modelResolver: AiModelResolver
  ) {}

  async extractDraft(
    user: AuthenticatedUser,
    body: ExtractListingDraftBody
  ): Promise<ExtractedListingDraftResponse> {
    if (!this.aiConfig.isRuntimeEnabled()) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Phase 4 AI assistant is disabled on this deployment."
      );
    }

    // Enforce current donor trust status (ADR-024) + explicit org opt-in (ADR-012)
    const orgRes = await this.pool.query<{
      id: string;
      type: string;
      verification_status: string;
      verification_expires_at: Date | string | null;
      ai_assistant_opt_in: boolean;
    }>(
      `SELECT o.id, o.type, o.verification_status, o.verification_expires_at, o.ai_assistant_opt_in
       FROM organizations o
       JOIN organization_members m ON m.organization_id = o.id
       WHERE m.user_id = $1 AND m.member_status = 'ACTIVE'
       ORDER BY o.created_at DESC
       LIMIT 1`,
      [user.id]
    );
    const org = orgRes.rows[0];
    if (!org || org.type !== "FOOD_DONOR") {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only verified Food Donor organizations may use the listing draft extractor."
      );
    }
    const isExpired =
      org.verification_expires_at !== null &&
      new Date(org.verification_expires_at).getTime() <= Date.now();
    if (org.verification_status !== "APPROVED" || isExpired) {
      throw new AppException(
        403,
        "ORG_NOT_VERIFIED",
        "Your Food Donor organization must be currently approved and unexpired."
      );
    }
    if (this.aiConfig.policy.requiresExplicitOrgOptIn && !org.ai_assistant_opt_in) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "AI assistant opt-in is not enabled for your organization."
      );
    }

    // Mandatory PII scrubbing BEFORE any external LLM call (ADR-012)
    const scrubbed = scrubPromptPii(body.rawText);

    const model = this.modelResolver.getLanguageModel();
    if (!model) {
      const deterministic = parseDeterministicBilingualDraft(scrubbed.scrubbedText);
      return applySafetyGuardrails(
        deterministic.draft,
        scrubbed.scrubbedText,
        scrubbed.scrubbedCount,
        "deterministic_fallback"
      );
    }

    try {
      const result = await generateText({
        model,
        output: Output.object({
          schema: ExtractedListingDraftFieldsSchema,
        }),
        abortSignal: AbortSignal.timeout(LLM_TIMEOUT_MS),
        system: [
          "You extract structured surplus food donation form drafts from Urdu, Roman Urdu, or English kitchen notes for FoodLoop Punjab.",
          "Return ONLY fields explicitly supported by the note; set missing or ambiguous fields to null.",
          "NEVER certify food safety, edibility, or allergen absence. NEVER invent personal contact details or street addresses.",
          "Use ONLY these categoryId values: COOKED_MEALS, BAKERY_FINISHED, DOUGH_BASED, DAIRY_PRODUCTS, SWEETS_CONFECTIONERY, PACKAGED_GROCERY, FRESH_PRODUCE.",
          "Use ONLY these quantityUnit values: kg, litre, portion, pack, box, tray.",
          "Use ONLY these storageCondition values: AMBIENT, CHILLED_0_TO_5C, FROZEN_BELOW_MINUS_18C, HOT_HELD_ABOVE_60C.",
        ].join(" "),
        prompt: `Locale hint: ${body.localeHint}\nKitchen note: ${scrubbed.scrubbedText}`,
      });

      return applySafetyGuardrails(
        result.output,
        scrubbed.scrubbedText,
        scrubbed.scrubbedCount,
        "llm"
      );
    } catch {
      // Mandatory graceful deterministic fallback (configs/agent.yaml: fallback_on_llm_error = deterministic_form)
      const fallback = parseDeterministicBilingualDraft(scrubbed.scrubbedText);
      return applySafetyGuardrails(
        fallback.draft,
        scrubbed.scrubbedText,
        scrubbed.scrubbedCount,
        "deterministic_fallback"
      );
    }
  }
}
