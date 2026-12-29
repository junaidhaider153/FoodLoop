#!/usr/bin/env node
/**
 * Synthetic Punjab local demo seed (T1.8):
 * - 1 Platform Admin
 * - 1 Approved Food Donor (Lahore Kitchen Demo)
 * - 3 Approved Recipient Organizations (for the 100-portion 3-NGO flow)
 * - 2 Published surplus listings (100 portions Biryani + 40 packs Bakery Bread)
 *
 * Refuses any non-local DATABASE_URL (ADR-008 / LESSONS_FROM_PROTOTYPE.md).
 * Safe to run repeatedly (idempotent).
 */
import "dotenv/config";
import { argon2Sync, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { assertLocalDatabaseUrl } from "./db-guard.mjs";

const { Client } = pg;
const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD ?? "DemoPass1234!";

function hashPasswordArgon2id(password) {
  const memory = 65536;
  const passes = 3;
  const parallelism = 1;
  const salt = randomBytes(16);
  const derived = argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: 32,
  });
  const saltB64 = salt.toString("base64").replace(/=+$/, "");
  const hashB64 = derived.toString("base64").replace(/=+$/, "");
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${saltB64}$${hashB64}`;
}

function fuzz(lat, lng, gridDeg = 0.004) {
  return {
    lat: Number((Math.round(lat / gridDeg) * gridDeg).toFixed(4)),
    lng: Number((Math.round(lng / gridDeg) * gridDeg).toFixed(4)),
  };
}

async function ensureUser(client, { email, fullName, systemRole = "USER", passwordHash }) {
  const existing = await client.query(`SELECT id FROM user_profiles WHERE email = $1`, [email]);
  if (existing.rowCount > 0) return existing.rows[0].id;

  const inserted = await client.query(
    `INSERT INTO user_profiles (
       auth_subject_id, email, password_hash, full_name,
       preferred_locale, system_role, account_status, email_verified_at
     )
     VALUES ($1, $2, $3, $4, 'en', $5, 'ACTIVE', NOW())
     RETURNING id`,
    [`local:${randomUUID()}`, email, passwordHash, fullName, systemRole]
  );
  return inserted.rows[0].id;
}

async function ensureApprovedOrg(
  client,
  {
    ownerUserId,
    adminUserId,
    type,
    legalName,
    displayName,
    pfaLicenseNumber,
    pccRegistrationNumber,
    contactPhone,
    contactEmail,
    city,
    areaPublicLabel,
    exactAddress,
    lat,
    lng,
  }
) {
  const existing = await client.query(`SELECT id FROM organizations WHERE contact_email = $1`, [
    contactEmail,
  ]);
  if (existing.rowCount > 0) {
    const orgId = existing.rows[0].id;
    const loc = await client.query(
      `SELECT id FROM organization_locations WHERE organization_id = $1 AND is_primary = true LIMIT 1`,
      [orgId]
    );
    return { orgId, locationId: loc.rows[0].id };
  }

  const orgRes = await client.query(
    `INSERT INTO organizations (
       type, legal_name, display_name, region_pack_id,
       pfa_license_number, pcc_registration_number,
       contact_phone, contact_email, verification_status,
       nacta_checked_at, nacta_checked_by, verified_at, verified_by,
       verification_expires_at
     )
     VALUES (
       $1, $2, $3, 'pk-punjab',
       $4, $5,
       $6, $7, 'APPROVED',
       NOW(), $8, NOW(), $8,
       NOW() + interval '180 days'
     )
     RETURNING id`,
    [
      type,
      legalName,
      displayName,
      pfaLicenseNumber,
      pccRegistrationNumber ?? null,
      contactPhone,
      contactEmail,
      adminUserId,
    ]
  );
  const orgId = orgRes.rows[0].id;

  await client.query(
    `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
     VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')
     ON CONFLICT (organization_id, user_id) DO NOTHING`,
    [orgId, ownerUserId]
  );

  const pub = fuzz(lat, lng);
  const locRes = await client.query(
    `INSERT INTO organization_locations (
       organization_id, label, city, area_public_label, exact_address,
       pickup_instructions, location, public_location, is_primary, is_active
     )
     VALUES (
       $1, 'Primary Branch', $2, $3, $4,
       'Ask for shift manager at rear service entrance',
       ST_SetSRID(ST_MakePoint($5, $6), 4326),
       ST_SetSRID(ST_MakePoint($7, $8), 4326),
       true, true
     )
     RETURNING id`,
    [orgId, city, areaPublicLabel, exactAddress, lng, lat, pub.lng, pub.lat]
  );

  return { orgId, locationId: locRes.rows[0].id };
}

async function ensurePublishedListing(
  client,
  { donorOrgId, locationId, createdBy, title, categoryId, totalQuantity, quantityUnit, storageCondition }
) {
  const existing = await client.query(
    `SELECT id FROM donations
     WHERE donor_organization_id = $1 AND title = $2 AND status = 'PUBLISHED'
     LIMIT 1`,
    [donorOrgId, title]
  );
  if (existing.rowCount > 0) return existing.rows[0].id;

  const res = await client.query(
    `INSERT INTO donations (
       donor_organization_id, pickup_location_id, created_by, category_id,
       title, description, total_quantity, quantity_unit, storage_condition,
       packaging_condition, allergens, prepared_at, food_expiry_at,
       collection_deadline, auto_accept_verified_ngos, donor_safety_attested_at,
       status, published_at
     )
     VALUES (
       $1, $2, $3, $4,
       $5, 'Synthetic Punjab local pilot demo listing.', $6::numeric(12,3), $7, $8,
       'Sealed food-grade containers', '[]'::jsonb,
       NOW() - interval '1 hour',
       NOW() + interval '8 hours',
       NOW() + interval '4 hours',
       false, NOW(),
       'PUBLISHED', NOW()
     )
     RETURNING id`,
    [donorOrgId, locationId, createdBy, categoryId, title, totalQuantity.toFixed(3), quantityUnit, storageCondition]
  );
  return res.rows[0].id;
}

async function main() {
  const url = process.env.DATABASE_URL ?? "postgresql://foodloop:foodloop_dev@localhost:5432/foodloop";
  assertLocalDatabaseUrl(url, "DATABASE_URL (demo seed)");

  const passwordHash = hashPasswordArgon2id(DEMO_PASSWORD);
  const client = new Client({ connectionString: url });
  await client.connect();

  try {
    await client.query("BEGIN");

    const adminId = await ensureUser(client, {
      email: "admin@demo.foodloop.local",
      fullName: "Punjab Pilot Admin",
      systemRole: "ADMIN",
      passwordHash,
    });

    const donorUserId = await ensureUser(client, {
      email: "donor@demo.foodloop.local",
      fullName: "Tariq Mahmood (Donor)",
      passwordHash,
    });
    const donorOrg = await ensureApprovedOrg(client, {
      ownerUserId: donorUserId,
      adminUserId: adminId,
      type: "FOOD_DONOR",
      legalName: "Lahore Heritage Kitchen Pvt Ltd",
      displayName: "Lahore Heritage Kitchen",
      pfaLicenseNumber: "PFA-LHR-DEMO-001",
      contactPhone: "+923001110001",
      contactEmail: "donor@demo.foodloop.local",
      city: "Lahore",
      areaPublicLabel: "Gulberg III",
      exactAddress: "Plot 14 Main Boulevard Gulberg III, Lahore",
      lat: 31.5102,
      lng: 74.3441,
    });

    const ngos = [
      {
        email: "ngo1@demo.foodloop.local",
        name: "Edhi Welfare Center Demo",
        area: "Model Town",
        lat: 31.4839,
        lng: 74.3257,
        pcc: "PCC-PB-DEMO-101",
        pfa: "PFA-LHR-NGO-101",
      },
      {
        email: "ngo2@demo.foodloop.local",
        name: "Alkhidmat Relief Demo",
        area: "Johar Town",
        lat: 31.4697,
        lng: 74.2728,
        pcc: "PCC-PB-DEMO-102",
        pfa: "PFA-LHR-NGO-102",
      },
      {
        email: "ngo3@demo.foodloop.local",
        name: "Saylani Dastarkhwan Demo",
        area: "Faisal Town",
        lat: 31.4749,
        lng: 74.3045,
        pcc: "PCC-PB-DEMO-103",
        pfa: "PFA-LHR-NGO-103",
      },
    ];

    for (const ngo of ngos) {
      const uid = await ensureUser(client, {
        email: ngo.email,
        fullName: ngo.name,
        passwordHash,
      });
      await ensureApprovedOrg(client, {
        ownerUserId: uid,
        adminUserId: adminId,
        type: "RECIPIENT_NGO",
        legalName: `${ngo.name} Trust`,
        displayName: ngo.name,
        pfaLicenseNumber: ngo.pfa,
        pccRegistrationNumber: ngo.pcc,
        contactPhone: "+923002220001",
        contactEmail: ngo.email,
        city: "Lahore",
        areaPublicLabel: ngo.area,
        exactAddress: `Center 12, ${ngo.area}, Lahore`,
        lat: ngo.lat,
        lng: ngo.lng,
      });
    }

    const biryaniId = await ensurePublishedListing(client, {
      donorOrgId: donorOrg.orgId,
      locationId: donorOrg.locationId,
      createdBy: donorUserId,
      title: "Chicken Biryani Trays (Demo 100 Portions)",
      categoryId: "COOKED_MEALS",
      totalQuantity: 100,
      quantityUnit: "portion",
      storageCondition: "HOT_HELD_ABOVE_60C",
    });

    const bakeryId = await ensurePublishedListing(client, {
      donorOrgId: donorOrg.orgId,
      locationId: donorOrg.locationId,
      createdBy: donorUserId,
      title: "Fresh Bakery Bread Packs (Demo)",
      categoryId: "BAKERY_FINISHED",
      totalQuantity: 40,
      quantityUnit: "pack",
      storageCondition: "AMBIENT",
    });

    await client.query("COMMIT");

    console.log("[seed-demo] Local Punjab demo data ready (idempotent):");
    console.log(`  Admin:  admin@demo.foodloop.local`);
    console.log(`  Donor:  donor@demo.foodloop.local`);
    console.log(`  NGOs:   ngo1@demo.foodloop.local, ngo2@demo.foodloop.local, ngo3@demo.foodloop.local`);
    console.log(`  100-portion listing UUID: ${biryaniId}`);
    console.log(`  40-pack bakery UUID:      ${bakeryId}`);
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[seed-demo] Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
