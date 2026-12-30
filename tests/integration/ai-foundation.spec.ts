import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { AiMcpToolsService } from "../../apps/api/src/modules/ai/ai-mcp-tools.service.js";
import { scrubPromptPii } from "../../apps/api/src/modules/ai/pii-scrubber.js";
import { EMAIL_PROVIDER } from "../../apps/api/src/modules/email/email-provider.interface.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

describe("Phase 4 T4.1 — AI Foundation, Guardrails, Org Opt-In & Read-Only MCP Tools", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let mcpTools: AiMcpToolsService;

  let donorToken: string;
  let donorOrgId: string;
  let donorLocationId: string;
  let donorDonationId: string;
  let otherDonorToken: string;
  let otherDonorOrgId: string;
  let ngoOrgId: string;

  const origAiEnabled = process.env.AI_ASSISTANT_ENABLED;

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
      .compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    mcpTools = moduleRef.get<AiMcpToolsService>(AiMcpToolsService);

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

    donorToken = await registerAndLogin("ai-donor1@foodloop.test", "AI Donor One");
    otherDonorToken = await registerAndLogin("ai-donor2@foodloop.test", "AI Donor Two");
    const ngoToken = await registerAndLogin("ai-ngo1@foodloop.test", "AI NGO One");

    const donorOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Lahore AI Kitchen Pvt Ltd",
        displayName: "Lahore AI Kitchen",
        pfaLicenseNumber: "PFA-AI-101",
        contactPhone: "+923001110001",
        contactEmail: "ai-donor1@foodloop.test",
        primaryLocation: {
          label: "Main Kitchen",
          city: "Lahore",
          areaPublicLabel: "Gulberg III",
          exactAddress: "Plot 88-B Secret Street Gulberg III Lahore",
          lat: 31.5105,
          lng: 74.344,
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
        legalName: "Other Kitchen Pvt Ltd",
        displayName: "Other Kitchen",
        pfaLicenseNumber: "PFA-AI-102",
        contactPhone: "+923001110002",
        contactEmail: "ai-donor2@foodloop.test",
        primaryLocation: {
          label: "Branch",
          city: "Lahore",
          areaPublicLabel: "DHA Phase 5",
          exactAddress: "Street 12 DHA Phase 5 Lahore",
          lat: 31.467,
          lng: 74.409,
        },
      })
      .expect(201);
    otherDonorOrgId = otherOrgRes.body.id;

    const ngoOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${ngoToken}`)
      .send({
        type: "RECIPIENT_NGO",
        legalName: "Gulberg Welfare Shelter",
        displayName: "Gulberg Welfare",
        pccRegistrationNumber: "PCC-AI-201",
        contactPhone: "+923009998887",
        contactEmail: "secret-shelter@foodloop.test",
        primaryLocation: {
          label: "Shelter HQ",
          city: "Lahore",
          areaPublicLabel: "Model Town",
          exactAddress: "Confidential Shelter House 19 Model Town Lahore",
          lat: 31.4825,
          lng: 74.324,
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
        title: "Chicken Biryani Trays",
        totalQuantity: 40,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Sealed foil trays",
        allergens: ["dairy"],
        preparedAt: new Date(now - 30 * 60_000).toISOString(),
        collectionDeadline: new Date(now + 120 * 60_000).toISOString(),
        foodExpiryAt: new Date(now + 240 * 60_000).toISOString(),
        donorSafetyAttested: true,
      })
      .expect(201);
    donorDonationId = draftRes.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${donorDonationId}/publish`)
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);
  });

  afterAll(async () => {
    if (origAiEnabled === undefined) delete process.env.AI_ASSISTANT_ENABLED;
    else process.env.AI_ASSISTANT_ENABLED = origAiEnabled;
    await app?.close();
  });

  it("stays safe-off by default and exposes non-negotiable ADR-012 guardrails", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/ai/status")
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);

    expect(res.body.enabled).toBe(false);
    expect(res.body.orgOptedIn).toBe(false);
    expect(res.body.effectiveEnabled).toBe(false);
    expect(res.body.capabilities.foodSafetyCertification).toBe(false);
    expect(res.body.capabilities.allergenAbsenceGuarantee).toBe(false);
    expect(res.body.capabilities.autonomousReservationMutation).toBe(false);
    expect(res.body.guardrails.allMcpToolsReadOnly).toBe(true);
    expect(res.body.guardrails.requireHumanConfirmationBeforeWrite).toBe(true);
    expect(res.body.guardrails.maxToolSteps).toBe(3);
    expect(res.body.guardrails.promptPiiScrubbing).toBe(true);
  });

  it("enforces org-admin BOLA on PATCH /organizations/:id/settings and activates AI only when both env and org opt-in are true", async () => {
    // Cross-org outsider rejected (BOLA)
    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${donorOrgId}/settings`)
      .set("Authorization", `Bearer ${otherDonorToken}`)
      .send({ aiAssistantOptIn: true })
      .expect(403);

    // Org admin enables opt-in
    const upd = await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${donorOrgId}/settings`)
      .set("Authorization", `Bearer ${donorToken}`)
      .send({ aiAssistantOptIn: true, autoAcceptVerifiedNgos: true })
      .expect(200);

    expect(upd.body.aiAssistantOptIn).toBe(true);
    expect(upd.body.autoAcceptVerifiedNgos).toBe(true);

    // Still inactive while AI_ASSISTANT_ENABLED is off
    const statusOff = await request(app.getHttpServer())
      .get("/api/v1/ai/status")
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);
    expect(statusOff.body.orgOptedIn).toBe(true);
    expect(statusOff.body.effectiveEnabled).toBe(false);

    // Active when both env flag and org opt-in are enabled
    process.env.AI_ASSISTANT_ENABLED = "true";
    const statusOn = await request(app.getHttpServer())
      .get("/api/v1/ai/status")
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);
    expect(statusOn.body.enabled).toBe(true);
    expect(statusOn.body.orgOptedIn).toBe(true);
    expect(statusOn.body.effectiveEnabled).toBe(true);

    // Non-opted-in org stays disabled even when global env flag is true
    const statusOther = await request(app.getHttpServer())
      .get("/api/v1/ai/status")
      .set("Authorization", `Bearer ${otherDonorToken}`)
      .expect(200);
    expect(statusOther.body.enabled).toBe(true);
    expect(statusOther.body.orgOptedIn).toBe(false);
    expect(statusOther.body.effectiveEnabled).toBe(false);

    // Verify audit log captured settings change
    const audit = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs
       WHERE organization_id = $1 AND action = 'ORGANIZATION_SETTINGS_UPDATED'`,
      [donorOrgId]
    );
    expect(audit.rowCount).toBe(1);

    delete process.env.AI_ASSISTANT_ENABLED;
  });

  it("deterministically scrubs Pakistani phones, CNICs, emails, GPS coords, and street addresses", () => {
    const raw =
      "50 plate biryani garam hai, call +92 300 1234567 or 0321-7654321, CNIC 35202-1234567-1, email chef@bakery.pk, pickup House 45 Street 9, 31.5105, 74.3440";
    const result = scrubPromptPii(raw);

    expect(result.scrubbedCount).toBeGreaterThanOrEqual(5);
    expect(result.scrubbedText).not.toContain("300 1234567");
    expect(result.scrubbedText).not.toContain("0321-7654321");
    expect(result.scrubbedText).not.toContain("35202-1234567-1");
    expect(result.scrubbedText).not.toContain("chef@bakery.pk");
    expect(result.scrubbedText).not.toContain("31.5105");
    expect(result.scrubbedText).not.toContain("House 45 Street 9");
    expect(result.scrubbedText).toContain("50 plate biryani garam hai");
  });

  it("enforces readOnlyHint: true, org-scoped BOLA, and zero NGO/address leakage in MCP tools", async () => {
    const metadata = mcpTools.getToolMetadata();
    expect(metadata.length).toBe(3);
    for (const toolMeta of metadata) {
      expect(toolMeta.readOnlyHint).toBe(true);
      expect(toolMeta.destructiveHint).toBe(false);
    }

    const categories = await mcpTools.listFoodCategories();
    expect(categories.some((c) => c.id === "COOKED_MEALS")).toBe(true);

    // Owner reads snapshot without exact address
    const ownSnapshot = await mcpTools.getListingUnclaimedSnapshot(donorOrgId, donorDonationId);
    expect(ownSnapshot).not.toBeNull();
    expect(ownSnapshot!.remainingQuantity).toBe(40);
    expect(ownSnapshot!.areaPublicLabel).toBe("Gulberg III");
    expect(JSON.stringify(ownSnapshot)).not.toContain("Secret Street");

    // Cross-org BOLA denied (returns null)
    const crossOrgSnapshot = await mcpTools.getListingUnclaimedSnapshot(
      otherDonorOrgId,
      donorDonationId
    );
    expect(crossOrgSnapshot).toBeNull();

    // Nearby NGO summary uses public_location only and returns zero PII / shelter addresses
    const nearbySummary = await mcpTools.listNearbyVerifiedNgosSummary(
      donorOrgId,
      donorDonationId,
      10
    );
    expect(nearbySummary).not.toBeNull();
    expect(nearbySummary!.nearbyVerifiedNgoCount).toBe(1);
    expect(nearbySummary!.citiesRepresented).toEqual(["Lahore"]);
    const serialized = JSON.stringify(nearbySummary);
    expect(serialized).not.toContain("Confidential Shelter");
    expect(serialized).not.toContain("secret-shelter@foodloop.test");
    expect(serialized).not.toContain("03009998887");
    expect(serialized).not.toContain("Gulberg Welfare");

    // Cross-org nearby summary denied
    expect(
      await mcpTools.listNearbyVerifiedNgosSummary(otherDonorOrgId, donorDonationId, 10)
    ).toBeNull();
  });
});
