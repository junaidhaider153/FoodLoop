import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ExpiryRiskTriageResponseSchema } from "../../packages/contracts/src/index.js";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { AI_MODEL_RESOLVER, type AiModelResolver } from "../../apps/api/src/modules/ai/ai-model.provider.js";
import { EMAIL_PROVIDER } from "../../apps/api/src/modules/email/email-provider.interface.js";
import { ExpirySweepService } from "../../apps/worker/src/expiry/expiry-sweep.service.js";
import { createStubLanguageModel } from "../helpers/mock-ai-model.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

describe("Phase 4 T4.3 — Expiry-Risk Triage (Deterministic + Optional LLM) & At-Most-Once Worker Nudge", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let sweepService: ExpirySweepService;

  let donorToken: string;
  let donorOrgId: string;
  let donorLocationId: string;
  let otherDonorToken: string;
  let otherDonorOrgId: string;
  let ngoOrgId: string;
  let highRiskDonationId: string;

  let activeModelMode: "mock_llm" | "failing_llm" | "none" = "none";
  const origAiEnabled = process.env.AI_ASSISTANT_ENABLED;

  const mockLlmModel = createStubLanguageModel(async () => ({
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          summary:
            "Over 60% of the pickup window has passed with 30 portions unclaimed. Enabling auto-accept and widening outreach beyond 10 km can accelerate pickup.",
          recommendations: [
            {
              code: "ENABLE_AUTO_ACCEPT",
              title: "Enable Auto-Accept Now",
              detail: "Allow verified nearby NGOs to confirm pickup instantly without waiting.",
            },
            {
              code: "WIDEN_OUTREACH_RADIUS",
              title: "Alert Adjacent Sectors",
              detail: "Reach verified welfare teams in neighboring sectors while pickup is open.",
            },
          ],
        }),
      },
    ],
    finishReason: { unified: "stop" as const, raw: "stop" },
    usage: {
      inputTokens: { total: 55, noCache: 55, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 45, text: 45, reasoning: 0 },
    },
    warnings: [],
  }));

  const failingLlmModel = createStubLanguageModel(async () => {
    throw new Error("Simulated LLM timeout");
  });

  const testModelResolver: AiModelResolver = {
    getLanguageModel: () => {
      if (activeModelMode === "mock_llm") return mockLlmModel;
      if (activeModelMode === "failing_llm") return failingLlmModel;
      return null;
    },
  };

  beforeAll(async () => {
    delete process.env.AI_ASSISTANT_ENABLED;
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);
    await resetTestDatabase(pool);
    sweepService = new ExpirySweepService(pool);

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

    donorToken = await registerAndLogin("triage-donor@foodloop.test", "Triage Donor");
    otherDonorToken = await registerAndLogin("triage-other@foodloop.test", "Other Donor");
    const ngoToken = await registerAndLogin("triage-ngo@foodloop.test", "Triage NGO");

    const donorOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Triage Kitchen Pvt Ltd",
        displayName: "Triage Kitchen",
        pfaLicenseNumber: "PFA-T43-01",
        contactPhone: "+923001112233",
        contactEmail: "triage-donor@foodloop.test",
        primaryLocation: {
          label: "Main Branch",
          city: "Lahore",
          areaPublicLabel: "Gulberg II",
          exactAddress: "Secret Plot 77 Gulberg II Lahore",
          lat: 31.515,
          lng: 74.348,
        },
      })
      .expect(201);
    donorOrgId = donorOrgRes.body.id;
    donorLocationId = donorOrgRes.body.primaryLocation.id;

    const otherOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${otherDonorToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Other Triage Donor",
        displayName: "Other Triage Donor",
        pfaLicenseNumber: "PFA-T43-02",
        contactPhone: "+923001112234",
        contactEmail: "triage-other@foodloop.test",
        primaryLocation: {
          label: "Branch",
          city: "Lahore",
          areaPublicLabel: "DHA",
          exactAddress: "Plot 9 DHA Lahore",
          lat: 31.47,
          lng: 74.4,
        },
      })
      .expect(201);
    otherDonorOrgId = otherOrgRes.body.id;

    const ngoOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${ngoToken}`)
      .send({
        type: "RECIPIENT_NGO",
        legalName: "Nearby Relief Welfare",
        displayName: "Nearby Relief",
        pccRegistrationNumber: "PCC-T43-01",
        contactPhone: "+923009991122",
        contactEmail: "confidential-ngo@foodloop.test",
        primaryLocation: {
          label: "Shelter",
          city: "Lahore",
          areaPublicLabel: "Model Town",
          exactAddress: "Private Shelter House 4 Model Town Lahore",
          lat: 31.485,
          lng: 74.328,
        },
      })
      .expect(201);
    ngoOrgId = ngoOrgRes.body.id;

    await pool.query(
      `UPDATE organizations
       SET verification_status = 'APPROVED',
           verified_at = NOW(),
           verification_expires_at = NOW() + interval '180 days'
       WHERE id = ANY($1::uuid[])`,
      [[donorOrgId, otherDonorOrgId, ngoOrgId]]
    );

    const now = Date.now();
    const draftRes = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        pickupLocationId: donorLocationId,
        categoryId: "COOKED_MEALS",
        title: "Daal Chawal Portions",
        totalQuantity: 30,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Sealed foil trays",
        allergens: [],
        preparedAt: new Date(now - 90 * 60_000).toISOString(),
        collectionDeadline: new Date(now + 45 * 60_000).toISOString(),
        foodExpiryAt: new Date(now + 180 * 60_000).toISOString(),
        autoAcceptVerifiedNgos: false,
        donorSafetyAttested: true,
      })
      .expect(201);
    highRiskDonationId = draftRes.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${highRiskDonationId}/publish`)
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);

    // Backdate published_at by 90 minutes so >65% of the pickup window has elapsed with 100% unreserved
    await pool.query(
      `UPDATE donations SET published_at = NOW() - interval '90 minutes' WHERE id = $1`,
      [highRiskDonationId]
    );
  });

  afterAll(async () => {
    if (origAiEnabled === undefined) delete process.env.AI_ASSISTANT_ENABLED;
    else process.env.AI_ASSISTANT_ENABLED = origAiEnabled;
    await app?.close();
  });

  it("works 100% deterministically when AI is disabled or LLM provider is down, without leaking NGO PII", async () => {
    delete process.env.AI_ASSISTANT_ENABLED;
    activeModelMode = "none";

    const resOff = await request(app.getHttpServer())
      .get(`/api/v1/ai/listings/${highRiskDonationId}/triage`)
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);

    const parsedOff = ExpiryRiskTriageResponseSchema.parse(resOff.body);
    expect(parsedOff.source).toBe("deterministic");
    expect(parsedOff.riskLevel).toBe("HIGH");
    expect(parsedOff.windowElapsedRatio).toBeGreaterThanOrEqual(0.5);
    expect(parsedOff.unreservedRatio).toBe(1);
    expect(parsedOff.nearbyVerifiedNgoCount).toBe(1);
    expect(parsedOff.requiresHumanConfirmation).toBe(true);
    expect(parsedOff.foodSafetyCertified).toBe(false);
    expect(parsedOff.recommendations.some((r) => r.code === "ENABLE_AUTO_ACCEPT")).toBe(true);

    // Ensure zero NGO PII or donor/shelter exact addresses leaked
    const serialized = JSON.stringify(parsedOff);
    expect(serialized).not.toContain("Private Shelter");
    expect(serialized).not.toContain("confidential-ngo@foodloop.test");
    expect(serialized).not.toContain("Secret Plot 77");

    // Now enable AI + opt-in, but simulate LLM outage — must fall back cleanly to deterministic Stage 1
    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${donorOrgId}/settings`)
      .set("Authorization", `Bearer ${donorToken}`)
      .send({ aiAssistantOptIn: true })
      .expect(200);
    process.env.AI_ASSISTANT_ENABLED = "true";
    activeModelMode = "failing_llm";

    const resOutage = await request(app.getHttpServer())
      .get(`/api/v1/ai/listings/${highRiskDonationId}/triage`)
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);

    expect(resOutage.body.source).toBe("deterministic");
    expect(resOutage.body.riskLevel).toBe("HIGH");
  });

  it("enriches recommendations when AI + opt-in are enabled and LLM succeeds, and enforces cross-org BOLA", async () => {
    process.env.AI_ASSISTANT_ENABLED = "true";
    activeModelMode = "mock_llm";

    // Cross-org donor blocked (BOLA)
    await request(app.getHttpServer())
      .get(`/api/v1/ai/listings/${highRiskDonationId}/triage`)
      .set("Authorization", `Bearer ${otherDonorToken}`)
      .expect(403);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/ai/listings/${highRiskDonationId}/triage`)
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);

    const parsed = ExpiryRiskTriageResponseSchema.parse(res.body);
    expect(parsed.source).toBe("llm_enriched");
    expect(parsed.riskLevel).toBe("HIGH");
    expect(parsed.foodSafetyCertified).toBe(false);
    expect(parsed.requiresHumanConfirmation).toBe(true);
    expect(parsed.recommendations.length).toBe(2);

    // Ensure auto_accept_verified_ngos was NOT mutated automatically
    const dbCheck = await pool.query<{ auto_accept_verified_ngos: boolean }>(
      `SELECT auto_accept_verified_ngos FROM donations WHERE id = $1`,
      [highRiskDonationId]
    );
    expect(dbCheck.rows[0]?.auto_accept_verified_ngos).toBe(false);
  });

  it("worker sends deterministic EXPIRY_RISK_TRIAGE IN_APP nudge strictly at-most-once across repeated sweeps", async () => {
    const sweep1 = await sweepService.runSweep();
    expect(sweep1.expiryRiskNudges).toBe(1);

    // Repeated 60s sweeps must NOT spam duplicate nudges
    const sweep2 = await sweepService.runSweep();
    const sweep3 = await sweepService.runSweep();
    expect(sweep2.expiryRiskNudges).toBe(0);
    expect(sweep3.expiryRiskNudges).toBe(0);

    const notifRes = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM notifications
       WHERE entity_type = 'donation'
         AND entity_id = $1
         AND event_type = 'EXPIRY_RISK_TRIAGE'`,
      [highRiskDonationId]
    );
    expect(Number(notifRes.rows[0]?.cnt)).toBe(1);

    const stampedRes = await pool.query<{ expiry_risk_nudge_sent_at: Date | null }>(
      `SELECT expiry_risk_nudge_sent_at FROM donations WHERE id = $1`,
      [highRiskDonationId]
    );
    expect(stampedRes.rows[0]?.expiry_risk_nudge_sent_at).not.toBeNull();
  });
});
