import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { RateLimiterService } from "../../apps/api/src/modules/auth/rate-limit.guard.js";
import { EMAIL_PROVIDER } from "../../apps/api/src/modules/email/email-provider.interface.js";
import {
  loadPunjabExportConfig,
  sanitizeCsvCell,
} from "../../apps/api/src/modules/reports/reports.service.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

describe("Ticket T3.4 — PFA Schedule I/II CSV Export & Completed-Only Impact Analytics (ADR-011, ADR-013, T-14)", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let rateLimiter: RateLimiterService;

  beforeAll(async () => {
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);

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
    rateLimiter = app.get(RateLimiterService);
  });

  beforeEach(async () => {
    rateLimiter.reset();
    await resetTestDatabase(pool);
  });

  afterAll(async () => {
    await app.close();
  });

  async function registerUser(email: string, role?: "ADMIN") {
    rateLimiter.reset();
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "StrongPassword#123", fullName: email.split("@")[0] });
    expect(res.status).toBe(201);
    const userId = res.body.user.id as string;
    if (role) {
      await pool.query(`UPDATE user_profiles SET system_role = $2 WHERE id = $1`, [userId, role]);
    }
    return { token: res.body.accessToken as string, userId };
  }

  async function createOrgWithUser(opts: {
    type: "FOOD_DONOR" | "RECIPIENT_NGO";
    email: string;
    legalName: string;
    pfa?: string;
    pcc?: string;
  }) {
    const u = await registerUser(opts.email);
    const o = await pool.query<{ id: string }>(
      `INSERT INTO organizations (
         type, legal_name, display_name, pfa_license_number, pcc_registration_number,
         contact_phone, contact_email, verification_status, verified_at, verification_expires_at
       )
       VALUES ($1, $2, $2, $3, $4, '+923001112233', $5, 'APPROVED', NOW(), NOW() + interval '180 days')
       RETURNING id`,
      [opts.type, opts.legalName, opts.pfa ?? null, opts.pcc ?? null, opts.email]
    );
    await pool.query(
      `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
       VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
      [o.rows[0]!.id, u.userId]
    );
    const l = await pool.query<{ id: string }>(
      `INSERT INTO organization_locations (
         organization_id, city, area_public_label, exact_address, location, public_location
       )
       VALUES ($1, 'Lahore', 'Gulberg', 'Plot 7', ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326), ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326))
       RETURNING id`,
      [o.rows[0]!.id]
    );
    return { ...u, orgId: o.rows[0]!.id, locationId: l.rows[0]!.id };
  }

  it("neutralizes CSV formula injection payloads and loads columns directly from configs/compliance_punjab.yaml", () => {
    const cfg = loadPunjabExportConfig();
    expect(cfg.columns).toHaveLength(15);
    expect(cfg.columns[0]).toBe("donation_date_pkt");
    expect(cfg.columns[1]).toBe("food_operator_name");
    expect(cfg.columns[3]).toBe("donor_organization_name");
    expect(cfg.columnsVerifiedAgainstGazette).toBe(false);

    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell("-1+1")).toBe("'-1+1");
    expect(sanitizeCsvCell("@HYPERLINK(\"http://evil\")")).toBe("\"'@HYPERLINK(\"\"http://evil\"\")\"");
    expect(sanitizeCsvCell("\t=1+1")).toBe("\"'\\t=1+1\"".replace("\\t", "\t"));
    expect(sanitizeCsvCell("Safe Biryani, Hot")).toBe("\"Safe Biryani, Hot\"");
  });

  it("exports completed-only PFA Schedule I/II CSV with PKT calendar-day boundaries, unit-separated totals, formula neutralization & org BOLA", async () => {
    const donor = await createOrgWithUser({
      type: "FOOD_DONOR",
      email: "donor@exp.test",
      legalName: "=Formula Kitchen Pvt Ltd",
      pfa: "PFA-LHR-991",
    });
    const ngo = await createOrgWithUser({
      type: "RECIPIENT_NGO",
      email: "ngo@exp.test",
      legalName: "Edhi Punjab Trust",
      pfa: "PFA-NGO-442",
      pcc: "PCC-PB-778",
    });
    const outsiderNgo = await createOrgWithUser({
      type: "RECIPIENT_NGO",
      email: "outsider@exp.test",
      legalName: "Unrelated Charity",
      pfa: "PFA-OUT-1",
      pcc: "PCC-OUT-1",
    });
    const admin = await registerUser("admin@exp.test", "ADMIN");

    async function insertDonationAndRes(opts: {
      title: string;
      unit: "portion" | "kg";
      requested: number;
      collected: number;
      status: "COMPLETED" | "REQUESTED" | "ACCEPTED" | "DISPUTED" | "CANCELLED";
      confirmedAtUtc: string;
      donorConfirmedOnly?: boolean;
      notes?: string;
    }) {
      const don = await pool.query<{ id: string }>(
        `INSERT INTO donations (
           donor_organization_id, pickup_location_id, created_by, category_id, title,
           total_quantity, committed_quantity, collected_quantity, quantity_unit,
           storage_condition, packaging_condition, prepared_at, food_expiry_at, collection_deadline,
           donor_safety_attested_at, status, published_at
         )
         VALUES (
           $1, $2, $3, 'COOKED_MEALS', $4,
           100.000, $5::numeric(12,3), $6::numeric(12,3), $7::quantity_unit,
           'HOT_HELD_ABOVE_60C', 'Sealed trays',
           '2026-06-30T10:00:00Z', '2026-07-02T10:00:00Z', '2026-07-01T10:00:00Z',
           NOW(), 'PUBLISHED', NOW()
         )
         RETURNING id`,
        [
          donor.orgId,
          donor.locationId,
          donor.userId,
          opts.title,
          opts.status === "CANCELLED" ? "0.000" : opts.requested.toFixed(3),
          opts.collected.toFixed(3),
          opts.unit,
        ]
      );

      const res = await pool.query<{ id: string }>(
        `INSERT INTO reservations (
           donation_id, recipient_organization_id, requested_by,
           requested_quantity, collected_quantity, quantity_unit, status,
           donor_reported_quantity, donor_confirmed_handover_at, recipient_confirmed_receipt_at,
           decision_reason
         )
         VALUES (
           $1, $2, $3,
           $4::numeric(12,3), $5::numeric(12,3), $6::quantity_unit, $7::reservation_status,
           $4::numeric(12,3), $8::timestamptz, $9::timestamptz, $10
         )
         RETURNING id`,
        [
          don.rows[0]!.id,
          ngo.orgId,
          ngo.userId,
          opts.requested.toFixed(3),
          opts.collected.toFixed(3),
          opts.unit,
          opts.status,
          opts.confirmedAtUtc,
          opts.status === "COMPLETED" ? opts.confirmedAtUtc : null,
          opts.notes ?? null,
        ]
      );
      return res.rows[0]!.id;
    }

    // 1. Completed portion rescue at 2026-06-30 19:30 UTC === 2026-07-01 00:30 PKT (falls in Q3, NOT Q2!)
    await insertDonationAndRes({
      title: "+Biryani Trays",
      unit: "portion",
      requested: 40,
      collected: 35,
      status: "COMPLETED",
      confirmedAtUtc: "2026-06-30T19:30:00Z",
      notes: "@CheckWeight",
    });

    // 2. Completed kg rescue on 2026-07-15 PKT
    await insertDonationAndRes({
      title: "Fresh Produce Crates",
      unit: "kg",
      requested: 20,
      collected: 12.5,
      status: "COMPLETED",
      confirmedAtUtc: "2026-07-15T08:00:00Z",
    });

    // 3. Non-completed reservations (including T-14 half-confirmed donor-only handover!) -> MUST BE EXCLUDED
    await insertDonationAndRes({
      title: "Half-Confirmed Only",
      unit: "portion",
      requested: 50,
      collected: 0,
      status: "ACCEPTED",
      confirmedAtUtc: "2026-07-15T09:00:00Z",
      donorConfirmedOnly: true,
    });
    await insertDonationAndRes({
      title: "Disputed Batch",
      unit: "kg",
      requested: 10,
      collected: 0,
      status: "DISPUTED",
      confirmedAtUtc: "2026-07-15T10:00:00Z",
    });

    // Impact analytics strictly counts COMPLETED only and separates kg vs portion (ADR-013, T-14)
    const impactRes = await request(app.getHttpServer())
      .get("/api/v1/analytics/impact?from=2026-07-01&to=2026-09-30")
      .set("Authorization", `Bearer ${donor.token}`);
    expect(impactRes.status).toBe(200);
    expect(impactRes.body.completedReservationsCount).toBe(2);
    expect(impactRes.body.totalsByUnit).toEqual([
      { quantityUnit: "kg", totalCollected: "12.500", completedReservationsCount: 1 },
      { quantityUnit: "portion", totalCollected: "35.000", completedReservationsCount: 1 },
    ]);

    // PKT boundary check: 2026-06-30T19:30:00Z is 2026-07-01 PKT -> excluded from Q2 (up to 2026-06-30 PKT)!
    const q2Res = await request(app.getHttpServer())
      .get("/api/v1/reports/donations?format=json&from=2026-04-01&to=2026-06-30")
      .set("Authorization", `Bearer ${donor.token}`);
    expect(q2Res.status).toBe(200);
    expect(q2Res.body.rowCount).toBe(0);

    // Q3 CSV download includes both completed rows, neutralizes =, +, @ formula cells, and maps PFA statutory terms
    const csvRes = await request(app.getHttpServer())
      .get("/api/v1/reports/donations?format=csv&from=2026-07-01&to=2026-09-30")
      .set("Authorization", `Bearer ${ngo.token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers["content-type"]).toContain("text/csv");
    expect(csvRes.headers["x-foodloop-gazette-columns-verified"]).toBe("false");

    const lines = csvRes.text.trim().split(/\r?\n/);
    expect(lines).toHaveLength(3); // 1 header + 2 completed rows
    expect(lines[0]).toContain("food_operator_name,food_operator_pfa_license,donor_organization_name");
    expect(lines[1]).toContain("2026-07-01,'=Formula Kitchen Pvt Ltd,PFA-LHR-991,Edhi Punjab Trust,PCC-PB-778,PFA-NGO-442");
    expect(lines[1]).toContain("'+Biryani Trays,35.000,portion");
    expect(lines[1]).toContain("'@CheckWeight");
    expect(csvRes.text).not.toContain("Half-Confirmed Only");
    expect(csvRes.text).not.toContain("Disputed Batch");

    // BOLA: outsider NGO sees 0 rows and gets 403 when explicitly requesting donor's orgId
    const outsiderCsv = await request(app.getHttpServer())
      .get("/api/v1/reports/donations?format=json&from=2026-07-01&to=2026-09-30")
      .set("Authorization", `Bearer ${outsiderNgo.token}`);
    expect(outsiderCsv.status).toBe(200);
    expect(outsiderCsv.body.rowCount).toBe(0);

    const outsiderCrossOrg = await request(app.getHttpServer())
      .get(`/api/v1/reports/donations?format=json&from=2026-07-01&to=2026-09-30&organizationId=${donor.orgId}`)
      .set("Authorization", `Bearer ${outsiderNgo.token}`);
    expect(outsiderCrossOrg.status).toBe(403);

    // Admin sees platform-wide totals and can filter by donor orgId
    const adminImpact = await request(app.getHttpServer())
      .get(`/api/v1/analytics/impact?from=2026-07-01&to=2026-09-30&organizationId=${donor.orgId}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminImpact.status).toBe(200);
    expect(adminImpact.body.completedReservationsCount).toBe(2);

    // Invalid date range -> 422
    const badRange = await request(app.getHttpServer())
      .get(`/api/v1/reports/donations?format=csv&from=2026-09-30&to=2026-07-01&organizationId=${randomUUID()}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(badRange.status).toBe(422);
  });
});
