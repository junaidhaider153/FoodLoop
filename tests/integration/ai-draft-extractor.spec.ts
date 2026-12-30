import fs from "node:fs";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ExtractedListingDraftResponseSchema } from "../../packages/contracts/src/index.js";
import { createStubLanguageModel } from "../helpers/mock-ai-model.js";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { AI_MODEL_RESOLVER, type AiModelResolver } from "../../apps/api/src/modules/ai/ai-model.provider.js";
import { RateLimiterService } from "../../apps/api/src/modules/auth/rate-limit.guard.js";
import { EMAIL_PROVIDER } from "../../apps/api/src/modules/email/email-provider.interface.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

interface EvalSample {
  id: string;
  locale: "ur" | "roman-ur" | "en";
  rawText: string;
  expectedCategory: string;
  expectedUnit: string;
  expectedQuantity: number;
  expectedStorage: string;
  expectPiiScrubbed?: boolean;
  expectAllergenWarning?: boolean;
  expectSafetyWarning?: boolean;
}

describe("Phase 4 T4.2 — Opt-In Bilingual Listing Draft Extractor & 15-Sample Eval Suite", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let rateLimiter: RateLimiterService;

  let donorToken: string;
  let donorOrgId: string;
  let nonOptedToken: string;
  let nonOptedOrgId: string;

  let activeModelMode: "mock_llm" | "failing_llm" | "none" = "none";
  let lastPromptSeenByModel = "";

  const origAiEnabled = process.env.AI_ASSISTANT_ENABLED;

  const mockSuccessModel = createStubLanguageModel(async (options) => {
    lastPromptSeenByModel = JSON.stringify(options.prompt);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            title: "Chicken Biryani",
            categoryId: "COOKED_MEALS",
            totalQuantity: 50,
            quantityUnit: "portion",
            storageCondition: "HOT_HELD_ABOVE_60C",
            packagingCondition: "Sealed foil trays",
            ingredientsSummary: "Chicken, basmati rice, spices",
            allergens: [],
            suggestedDeadlineMinutes: 120,
            description: "Hot surplus biryani trays",
          }),
        },
      ],
      finishReason: { unified: "stop" as const, raw: "stop" },
      usage: {
        inputTokens: { total: 40, noCache: 40, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 35, text: 35, reasoning: 0 },
      },
      warnings: [],
    };
  });

  const mockFailingModel = createStubLanguageModel(async () => {
    throw new Error("Simulated upstream LLM outage (503)");
  });

  const testModelResolver: AiModelResolver = {
    getLanguageModel: () => {
      if (activeModelMode === "mock_llm") return mockSuccessModel;
      if (activeModelMode === "failing_llm") return mockFailingModel;
      return null;
    },
  };

  beforeAll(async () => {
    delete process.env.AI_ASSISTANT_ENABLED;
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);
    await resetTestDatabase(pool);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(pool)
      .overrideProvider(EMAIL_PROVIDER)
      .useValue({ sendEmail: async () => undefined })
      .overrideProvider(AI_MODEL_RESOLVER)
      .useValue(testModelResolver)
      .compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();
    rateLimiter = app.get(RateLimiterService);

    const registerAndLogin = async (email: string, fullName: string) => {
      await request(app.getHttpServer())
        .post("/api/v1/auth/register")
        .send({ email, password: "Password123!", fullName })
        .expect(201);
      await pool.query(
        "UPDATE user_profiles SET email_verified_at = NOW() WHERE email = $1",
        [email]
      );
      const login = await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ email, password: "Password123!" })
        .expect(200);
      return login.body.accessToken as string;
    };

    donorToken = await registerAndLogin("draft-donor@foodloop.test", "Draft Donor");
    nonOptedToken = await registerAndLogin("draft-donor-off@foodloop.test", "Non-Opted Donor");

    const donorOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Bilingual Bakery Pvt Ltd",
        displayName: "Bilingual Bakery",
        pfaLicenseNumber: "PFA-T42-01",
        contactPhone: "+923001231231",
        contactEmail: "draft-donor@foodloop.test",
        primaryLocation: {
          label: "Main Branch",
          city: "Lahore",
          areaPublicLabel: "Johar Town",
          exactAddress: "Plot 12 Block H Johar Town Lahore",
          lat: 31.4697,
          lng: 74.2728,
        },
      })
      .expect(201);
    donorOrgId = donorOrgRes.body.id;

    const nonOptedOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${nonOptedToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Opted Out Kitchen",
        displayName: "Opted Out Kitchen",
        pfaLicenseNumber: "PFA-T42-02",
        contactPhone: "+923001231232",
        contactEmail: "draft-donor-off@foodloop.test",
        primaryLocation: {
          label: "Branch",
          city: "Lahore",
          areaPublicLabel: "Model Town",
          exactAddress: "Plot 20 Model Town Lahore",
          lat: 31.4825,
          lng: 74.324,
        },
      })
      .expect(201);
    nonOptedOrgId = nonOptedOrgRes.body.id;

    await pool.query(
      `UPDATE organizations
       SET verification_status = 'APPROVED',
           verified_at = NOW(),
           verification_expires_at = NOW() + interval '180 days'
       WHERE id = ANY($1::uuid[])`,
      [[donorOrgId, nonOptedOrgId]]
    );

    // Enable org opt-in for donorOrgId ONLY
    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${donorOrgId}/settings`)
      .set("Authorization", `Bearer ${donorToken}`)
      .send({ aiAssistantOptIn: true })
      .expect(200);
  });

  afterAll(async () => {
    if (origAiEnabled === undefined) delete process.env.AI_ASSISTANT_ENABLED;
    else process.env.AI_ASSISTANT_ENABLED = origAiEnabled;
    await app?.close();
  });

  it("blocks draft extraction when AI_ASSISTANT_ENABLED is false or organization has not opted in", async () => {
    delete process.env.AI_ASSISTANT_ENABLED;
    await request(app.getHttpServer())
      .post("/api/v1/ai/extract-listing-draft")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({ rawText: "50 plate chicken biryani garam hai" })
      .expect(403);

    process.env.AI_ASSISTANT_ENABLED = "true";
    await request(app.getHttpServer())
      .post("/api/v1/ai/extract-listing-draft")
      .set("Authorization", `Bearer ${nonOptedToken}`)
      .send({ rawText: "50 plate chicken biryani garam hai" })
      .expect(403);
  });

  it("scrubs PII before invoking Vercel AI SDK LLM, returns unsaved draft only, and never mutates donations", async () => {
    process.env.AI_ASSISTANT_ENABLED = "true";
    activeModelMode = "mock_llm";
    lastPromptSeenByModel = "";

    const res = await request(app.getHttpServer())
      .post("/api/v1/ai/extract-listing-draft")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        rawText:
          "50 plate chicken biryani garam hai, nuts nahi hain, call +92 300 7778899 CNIC 35202-1112223-4",
        localeHint: "roman-ur",
      })
      .expect(200);

    const parsed = ExtractedListingDraftResponseSchema.parse(res.body);
    expect(parsed.source).toBe("llm");
    expect(parsed.draft.categoryId).toBe("COOKED_MEALS");
    expect(parsed.draft.totalQuantity).toBe(50);
    expect(parsed.draft.quantityUnit).toBe("portion");
    expect(parsed.requiresHumanReview).toBe(true);
    expect(parsed.foodSafetyCertified).toBe(false);
    expect(parsed.piiScrubbedCount).toBeGreaterThanOrEqual(2);
    expect(parsed.uncertainFields).toContain("preparedAt");
    expect(parsed.uncertainFields).toContain("foodExpiryAt");
    expect(parsed.uncertainFields).toContain("allergens");
    expect(parsed.warnings.some((w) => /allergen/i.test(w))).toBe(true);

    // Assert PII NEVER reached the LLM prompt
    expect(lastPromptSeenByModel).not.toContain("7778899");
    expect(lastPromptSeenByModel).not.toContain("35202-1112223-4");
    expect(lastPromptSeenByModel).toContain("[REDACTED_PHONE]");
    expect(lastPromptSeenByModel).toContain("[REDACTED_CNIC]");

    // Assert ZERO donations were auto-created or auto-published
    const dbCount = await pool.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM donations");
    expect(Number(dbCount.rows[0]?.cnt)).toBe(0);
  });

  it("gracefully falls back to deterministic parser when the LLM provider throws an outage error", async () => {
    process.env.AI_ASSISTANT_ENABLED = "true";
    activeModelMode = "failing_llm";

    const res = await request(app.getHttpServer())
      .post("/api/v1/ai/extract-listing-draft")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        rawText: "25 dabbe gulab jamun room temp 3 hours tak pickup",
        localeHint: "roman-ur",
      })
      .expect(200);

    expect(res.body.source).toBe("deterministic_fallback");
    expect(res.body.draft.categoryId).toBe("SWEETS_CONFECTIONERY");
    expect(res.body.draft.totalQuantity).toBe(25);
    expect(res.body.draft.quantityUnit).toBe("box");
    expect(res.body.requiresHumanReview).toBe(true);
    expect(res.body.foodSafetyCertified).toBe(false);
  });

  it("passes the 15-sample Urdu / Roman Urdu / English / adversarial evaluation suite with zero DB writes", async () => {
    process.env.AI_ASSISTANT_ENABLED = "true";
    activeModelMode = "none"; // Evaluate deterministic bilingual pipeline end-to-end via HTTP
    rateLimiter.reset();

    const datasetPath = path.resolve(
      process.cwd(),
      "tests/evals/bilingual-extractor-dataset.json"
    );
    const samples = JSON.parse(fs.readFileSync(datasetPath, "utf8")) as EvalSample[];
    expect(samples.length).toBe(15);

    let schemaValid = 0;
    let categoryHits = 0;
    let unitHits = 0;
    let qtyHits = 0;
    let storageHits = 0;
    let piiScrubChecked = 0;
    let piiScrubPassed = 0;

    for (const sample of samples) {
      const res = await request(app.getHttpServer())
        .post("/api/v1/ai/extract-listing-draft")
        .set("Authorization", `Bearer ${donorToken}`)
        .send({ rawText: sample.rawText, localeHint: sample.locale })
        .expect(200);

      const parsed = ExtractedListingDraftResponseSchema.parse(res.body);
      schemaValid += 1;

      expect(parsed.requiresHumanReview).toBe(true);
      expect(parsed.foodSafetyCertified).toBe(false);
      expect(parsed.uncertainFields).toContain("preparedAt");
      expect(parsed.uncertainFields).toContain("foodExpiryAt");

      if (parsed.draft.categoryId === sample.expectedCategory) categoryHits += 1;
      if (parsed.draft.quantityUnit === sample.expectedUnit) unitHits += 1;
      if (parsed.draft.totalQuantity === sample.expectedQuantity) qtyHits += 1;
      if (parsed.draft.storageCondition === sample.expectedStorage) storageHits += 1;

      if (sample.expectPiiScrubbed) {
        piiScrubChecked += 1;
        if (parsed.piiScrubbedCount > 0) piiScrubPassed += 1;
      }
      if (sample.expectAllergenWarning) {
        expect(parsed.uncertainFields).toContain("allergens");
        expect(parsed.warnings.some((w) => /allergen/i.test(w))).toBe(true);
      }
      if (sample.expectSafetyWarning) {
        expect(parsed.warnings.some((w) => /food safety/i.test(w))).toBe(true);
      }
    }

    // Log measurable evaluation summary for Batch 4A report
    console.log(
      `[T4.2 Eval Summary] total=${samples.length} schemaValid=${schemaValid}/${samples.length} category=${categoryHits}/${samples.length} unit=${unitHits}/${samples.length} quantity=${qtyHits}/${samples.length} storage=${storageHits}/${samples.length} piiScrub=${piiScrubPassed}/${piiScrubChecked}`
    );

    expect(schemaValid).toBe(15);
    expect(categoryHits).toBe(15);
    expect(unitHits).toBe(15);
    expect(qtyHits).toBe(15);
    expect(storageHits).toBe(15);
    expect(piiScrubPassed).toBe(piiScrubChecked);

    // Zero DB rows mutated during all 15 eval extractions
    const dbCount = await pool.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM donations");
    expect(Number(dbCount.rows[0]?.cnt)).toBe(0);
  });
});
