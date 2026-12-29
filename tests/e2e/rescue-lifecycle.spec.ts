import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type pg from "pg";
import { hashPassword } from "../../apps/api/src/modules/auth/password-hash.js";
import { fuzzPublicCoordinate } from "../../packages/contracts/src/index.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

const TEST_PASSWORD = "FoodLoop#E2E!2026";
const PRIVATE_DONOR_STREET = "Plot 88-B Private Kitchen Alley, Back Gate 4";

interface SeededParty {
  userId: string;
  email: string;
  orgId: string;
  locationId: string;
}

async function seedApprovedParty(
  pool: pg.Pool,
  opts: {
    type: "FOOD_DONOR" | "RECIPIENT_NGO";
    email: string;
    fullName: string;
    displayName: string;
    areaPublicLabel: string;
    exactAddress: string;
    lat: number;
    lng: number;
  }
): Promise<SeededParty> {
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const uRes = await pool.query<{ id: string }>(
    `INSERT INTO user_profiles (auth_subject_id, email, full_name, password_hash, email_verified_at)
     VALUES ($1, $2, $3, $4, NOW())
     RETURNING id`,
    [`e2e_${randomUUID()}`, opts.email, opts.fullName, passwordHash]
  );
  const userId = uRes.rows[0]!.id;

  const oRes = await pool.query<{ id: string }>(
    `INSERT INTO organizations (
       type, legal_name, display_name, pfa_license_number, pcc_registration_number,
       contact_phone, contact_email, verification_status, verified_at, verification_expires_at
     )
     VALUES ($1, $2, $3, $4, $5, '+923001234567', $6, 'APPROVED', NOW(), NOW() + interval '180 days')
     RETURNING id`,
    [
      opts.type,
      `${opts.displayName} Legal`,
      opts.displayName,
      opts.type === "FOOD_DONOR" ? "PFA-LHR-E2E-1" : null,
      opts.type === "RECIPIENT_NGO" ? "PCC-PB-E2E-1" : null,
      opts.email,
    ]
  );
  const orgId = oRes.rows[0]!.id;

  await pool.query(
    `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
     VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
    [orgId, userId]
  );

  const fuzzed = fuzzPublicCoordinate(opts.lat, opts.lng);
  const lRes = await pool.query<{ id: string }>(
    `INSERT INTO organization_locations (
       organization_id, label, city, area_public_label, exact_address, pickup_instructions,
       location, public_location, is_primary
     )
     VALUES (
       $1, 'Main Branch', 'Lahore', $2, $3, 'Ring service bell',
       ST_SetSRID(ST_MakePoint($4, $5), 4326),
       ST_SetSRID(ST_MakePoint($6, $7), 4326),
       true
     )
     RETURNING id`,
    [orgId, opts.areaPublicLabel, opts.exactAddress, opts.lng, opts.lat, fuzzed.lng, fuzzed.lat]
  );

  return {
    userId,
    email: opts.email,
    orgId,
    locationId: lRes.rows[0]!.id,
  };
}

async function loginThroughUi(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(TEST_PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("nav-logout")).toBeVisible();
}

async function assertNoHorizontalOverflowAt360px(page: Page): Promise<void> {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dims.clientWidth).toBeLessThanOrEqual(360);
  expect(dims.scrollWidth).toBeLessThanOrEqual(dims.clientWidth + 2);
}

test.describe("Gate G2 — Full Rescue Lifecycle E2E (360px Mobile Viewport)", () => {
  let pool: pg.Pool;

  test.beforeAll(async () => {
    pool = createTestPool(10);
    await ensureTestDatabaseSchema(pool);
  });

  test.beforeEach(async () => {
    await resetTestDatabase(pool);
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test("publish -> nearby discover (fuzzed) -> reserve -> accept -> QR+PIN pass -> donor PIN keypad -> two-party COMPLETED", async ({
    browser,
  }) => {
    const donor = await seedApprovedParty(pool, {
      type: "FOOD_DONOR",
      email: "donor.e2e@foodloop.test",
      fullName: "Bilal Donor",
      displayName: "Al-Madina Catering",
      areaPublicLabel: "Gulberg III",
      exactAddress: PRIVATE_DONOR_STREET,
      lat: 31.5105,
      lng: 74.3492,
    });

    const ngo = await seedApprovedParty(pool, {
      type: "RECIPIENT_NGO",
      email: "ngo.e2e@foodloop.test",
      fullName: "Sana Coordinator",
      displayName: "Edhi Welfare Lahore",
      areaPublicLabel: "Liberty Market",
      exactAddress: "Shelter Block 12, Lahore",
      lat: 31.513,
      lng: 74.345,
    });

    const donorContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const ngoContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const donorPage = await donorContext.newPage();
    const ngoPage = await ngoContext.newPage();

    try {
      // 1. Donor logs in and publishes a 50-portion listing on 360px mobile
      await loginThroughUi(donorPage, donor.email);
      await donorPage.getByTestId("new-listing-link").click();
      await expect(donorPage).toHaveURL(/\/donor\/listings\/new$/);
      await assertNoHorizontalOverflowAt360px(donorPage);

      await donorPage.getByTestId("listing-title").fill("E2E Chicken Biryani Trays");
      await donorPage.getByTestId("listing-quantity").fill("50");
      await donorPage.getByTestId("listing-safety-attest").check();
      await donorPage.getByTestId("listing-publish-submit").click();

      await expect(donorPage).toHaveURL(/\/donor\/listings$/);
      await expect(donorPage.getByText("E2E Chicken Biryani Trays")).toBeVisible();

      const donDb = await pool.query<{ id: string }>(
        `SELECT id FROM donations WHERE title = 'E2E Chicken Biryani Trays'`
      );
      const donationId = donDb.rows[0]!.id;
      await expect(donorPage.getByTestId(`donor-listing-status-${donationId}`)).toHaveText("PUBLISHED");

      // 2. NGO logs in -> lands on /ngo/discover, verifies fuzzed discovery & zero exact-address leakage
      await loginThroughUi(ngoPage, ngo.email);
      await expect(ngoPage).toHaveURL(/\/ngo\/discover$/);
      await assertNoHorizontalOverflowAt360px(ngoPage);

      const discoverCard = ngoPage.getByTestId(`discover-item-${donationId}`);
      await expect(discoverCard).toBeVisible();
      await expect(discoverCard).toContainText("Gulberg III");
      await expect(discoverCard).not.toContainText(PRIVATE_DONOR_STREET);

      // 3. NGO verifies atomic nearby-NGO in-app alert arrived in /notifications
      await ngoPage.getByTestId("nav-notifications").click();
      await expect(ngoPage).toHaveURL(/\/notifications$/);
      await expect(ngoPage.getByTestId("notifications-list")).toContainText("E2E Chicken Biryani Trays");
      const notifRow = await pool.query<{ id: string }>(
        `SELECT id FROM notifications WHERE user_id = $1 AND event_type = 'NEW_LISTING_NEARBY' LIMIT 1`,
        [ngo.userId]
      );
      await ngoPage.getByTestId(`notification-mark-read-${notifRow.rows[0]!.id}`).click();
      await expect(ngoPage.getByTestId("notifications-unread-count")).toHaveText("0");

      // 4. NGO returns to /ngo/discover and reserves 30 portions
      await ngoPage.getByTestId("nav-ngo-discover").click();
      await ngoPage.getByTestId(`reserve-open-${donationId}`).click();
      await expect(ngoPage.getByTestId("reserve-sheet")).toBeVisible();
      await ngoPage.getByTestId("reserve-qty-input").fill("30");
      await ngoPage.getByTestId("reserve-collector-name").fill("Driver Tariq");
      await ngoPage.getByTestId("reserve-submit").click();
      await expect(ngoPage.getByTestId("reserve-success")).toBeVisible();

      const resDb = await pool.query<{ id: string }>(
        `SELECT id FROM reservations WHERE donation_id = $1`,
        [donationId]
      );
      const reservationId = resDb.rows[0]!.id;

      // Exact address must still be redacted while REQUESTED
      await ngoPage.getByTestId("nav-ngo-reservations").click();
      const ngoResCard = ngoPage.getByTestId(`ngo-reservation-${reservationId}`);
      await expect(ngoResCard).toBeVisible();
      await expect(ngoPage.getByTestId(`reservation-status-${reservationId}`)).toHaveText("REQUESTED");
      await expect(ngoResCard).not.toContainText(PRIVATE_DONOR_STREET);

      // 5. Donor accepts reservation on /donor/requests
      await donorPage.getByTestId("nav-donor-requests").click();
      await expect(donorPage).toHaveURL(/\/donor\/requests$/);
      await donorPage.getByTestId(`accept-reservation-${reservationId}`).click();
      await expect(donorPage.getByTestId(`reservation-status-${reservationId}`)).toHaveText("ACCEPTED");

      // 6. NGO sees exact address revealed and generates delegated QR+PIN pickup pass
      await ngoPage.reload();
      await expect(ngoPage.getByTestId(`reservation-status-${reservationId}`)).toHaveText("ACCEPTED");
      await expect(ngoPage.getByTestId(`ngo-reservation-${reservationId}`)).toContainText(
        PRIVATE_DONOR_STREET
      );
      await ngoPage.getByTestId(`open-pass-${reservationId}`).click();
      await expect(ngoPage).toHaveURL(new RegExp(`/ngo/reservations/${reservationId}/pass$`));
      await assertNoHorizontalOverflowAt360px(ngoPage);

      await ngoPage.getByTestId("issue-pickup-pass-btn").click();
      await expect(ngoPage.getByTestId("pickup-pass-card")).toBeVisible();
      await expect(ngoPage.getByTestId("pickup-pass-qr")).toBeVisible();
      const pinText = (await ngoPage.getByTestId("pickup-pass-pin").textContent())?.trim() ?? "";
      expect(pinText).toMatch(/^\d{6}$/);
      const waHref = await ngoPage.getByTestId("pickup-pass-whatsapp").getAttribute("href");
      expect(waHref).toContain("https://wa.me/?text=");
      expect(decodeURIComponent(waHref ?? "")).toContain(pinText);

      // 7. Donor taps 6-digit PIN on touch keypad at /donor/handover/[id] with partial qty 25/30
      await donorPage.getByTestId(`open-handover-${reservationId}`).click();
      await expect(donorPage).toHaveURL(new RegExp(`/donor/handover/${reservationId}$`));
      await assertNoHorizontalOverflowAt360px(donorPage);

      for (const digit of pinText) {
        await donorPage.getByTestId(`pin-key-${digit}`).click();
      }
      await expect(donorPage.getByTestId("donor-pin-input")).toHaveValue(pinText);
      await donorPage.getByTestId("donor-handover-qty").fill("25");
      await donorPage.getByTestId("donor-handover-submit").click();
      await expect(donorPage.getByTestId("handover-notice")).toContainText("Donor handover confirmed");

      // 8. NGO confirms receipt of 25 portions -> COMPLETED + partial reconciliation
      await ngoPage.reload();
      await expect(ngoPage.getByTestId("recipient-confirm-qty")).toHaveValue("25.000");
      await ngoPage.getByTestId("recipient-confirm-submit").click();
      await expect(ngoPage.getByTestId("handover-status")).toHaveText("COMPLETED");

      // 9. Verify PostgreSQL accounting invariants & single-use token consumption directly
      const finalDb = await pool.query<{
        res_status: string;
        res_collected: string;
        don_committed: string;
        don_collected: string;
        token_used: boolean;
      }>(
        `SELECT r.status AS res_status,
                r.collected_quantity::text AS res_collected,
                d.committed_quantity::text AS don_committed,
                d.collected_quantity::text AS don_collected,
                EXISTS (
                  SELECT 1 FROM collection_tokens ct
                  WHERE ct.reservation_id = r.id AND ct.used_at IS NOT NULL
                ) AS token_used
         FROM reservations r
         JOIN donations d ON d.id = r.donation_id
         WHERE r.id = $1`,
        [reservationId]
      );
      expect(finalDb.rows[0]).toEqual({
        res_status: "COMPLETED",
        res_collected: "25.000",
        don_committed: "25.000",
        don_collected: "25.000",
        token_used: true,
      });
    } finally {
      await donorContext.close();
      await ngoContext.close();
    }
  });

  test("T2.2 retry-after-network-loss keeps the same Idempotency-Key and creates only one reservation", async ({
    page,
  }) => {
    const donor = await seedApprovedParty(pool, {
      type: "FOOD_DONOR",
      email: "donor.retry@foodloop.test",
      fullName: "Retry Donor",
      displayName: "Lahore Bakery",
      areaPublicLabel: "Model Town",
      exactAddress: "Model Town Block C, Street 2",
      lat: 31.483,
      lng: 74.327,
    });
    const ngo = await seedApprovedParty(pool, {
      type: "RECIPIENT_NGO",
      email: "ngo.retry@foodloop.test",
      fullName: "Retry NGO",
      displayName: "Akhuwat Food Relief",
      areaPublicLabel: "Model Town",
      exactAddress: "Model Town Shelter 5",
      lat: 31.485,
      lng: 74.328,
    });

    const donRes = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id,
         title, total_quantity, quantity_unit, storage_condition, packaging_condition,
         prepared_at, food_expiry_at, collection_deadline, donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS', 'Retry Safety Meals', 40, 'portion',
         'HOT_HELD_ABOVE_60C', 'Boxes', NOW() - interval '30 minutes',
         NOW() + interval '5 hours', NOW() + interval '2 hours', NOW(), 'PUBLISHED', NOW()
       )
       RETURNING id`,
      [donor.orgId, donor.locationId, donor.userId]
    );
    const donationId = donRes.rows[0]!.id;

    await loginThroughUi(page, ngo.email);
    await expect(page).toHaveURL(/\/ngo\/discover$/);

    // Intercept the FIRST reservation POST: let server commit it, then abort the response to simulate network drop!
    let interceptedOnce = false;
    await page.route(`**/api/v1/donations/${donationId}/reservations`, async (route) => {
      if (!interceptedOnce) {
        interceptedOnce = true;
        await route.fetch(); // Backend actually writes the reservation
        await route.abort("failed"); // Browser loses connection before reading 201
        return;
      }
      await route.continue();
    });

    await page.getByTestId(`reserve-open-${donationId}`).click();
    await page.getByTestId("reserve-qty-input").fill("15");
    const keyBeforeRetry = (await page.getByTestId("reserve-idempotency-key").textContent())?.trim();
    expect(keyBeforeRetry).toBeTruthy();

    // First click suffers simulated network drop
    await page.getByTestId("reserve-submit").click();
    await expect(page.getByTestId("discover-error")).toBeVisible();
    // Reserve sheet stays open with the EXACT same Idempotency-Key
    await expect(page.getByTestId("reserve-idempotency-key")).toHaveText(keyBeforeRetry!);

    // Second click retries with the preserved key -> replays 200 without duplicating hold
    await page.getByTestId("reserve-submit").click();
    await expect(page.getByTestId("reserve-success")).toBeVisible();

    const countRes = await pool.query<{ c: number; committed: string }>(
      `SELECT COUNT(*)::int AS c,
              (SELECT committed_quantity::text FROM donations WHERE id = $1) AS committed
       FROM reservations
       WHERE donation_id = $1`,
      [donationId]
    );
    expect(countRes.rows[0]).toEqual({ c: 1, committed: "15.000" });
  });
});
