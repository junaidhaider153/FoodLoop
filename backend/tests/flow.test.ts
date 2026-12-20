import { execSync } from "child_process";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";

const { testDatabaseUrl, testDirectUrl } = vi.hoisted(() => {
  const dotenv = require("dotenv");
  const pathMod = require("path");
  dotenv.config({ path: pathMod.resolve(__dirname, "../.env") });

  const baseDb = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "";
  const baseDirect = process.env.TEST_DIRECT_URL || process.env.DIRECT_URL || baseDb;

  const makeUrl = (u: string) => {
    if (!u) return "";
    const parsed = new URL(u);
    parsed.searchParams.set("schema", "test");
    return parsed.toString();
  };

  const dbUrl = makeUrl(baseDb);
  const directUrl = makeUrl(baseDirect);

  if (dbUrl) process.env.DATABASE_URL = dbUrl;
  if (directUrl) process.env.DIRECT_URL = directUrl;
  process.env.JWT_SECRET = "test-secret-key";
  process.env.GEMINI_API_KEY = "";

  return { testDatabaseUrl: dbUrl, testDirectUrl: directUrl };
});

import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { runExpiry } from "../src/services/expiryJob";

const hasDb = Boolean(testDatabaseUrl && testDirectUrl);
const app = createApp();

describe.skipIf(!hasDb)("FoodLoop end-to-end API flow (Postgres test schema)", () => {
  let donorToken = "";
  let ngo1Token = "";
  let ngo2Token = "";
  let listingId = "";
  let reservationId = "";

  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(__dirname, ".."),
      env: {
        ...process.env,
        DATABASE_URL: testDatabaseUrl,
        DIRECT_URL: testDirectUrl,
      },
      stdio: "pipe",
    });

    await prisma.notification.deleteMany();
    await prisma.reservation.deleteMany();
    await prisma.listing.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Registers donor and NGOs, and logs in", async () => {
    const donorReg = await request(app).post("/api/auth/register").send({
      role: "DONOR",
      name: "Test Bakery",
      businessType: "bakery",
      email: "test-bakery@example.com",
      password: "password123",
      address: "Faisalabad Center",
      lat: 31.4504,
      lng: 73.135,
    });
    expect(donorReg.status).toBe(201);
    expect(donorReg.body.token).toBeTruthy();
    expect(donorReg.body.user.passwordHash).toBeUndefined();

    const donorLogin = await request(app).post("/api/auth/login").send({
      email: "test-bakery@example.com",
      password: "password123",
    });
    expect(donorLogin.status).toBe(200);
    donorToken = donorLogin.body.token;

    const ngo1Reg = await request(app).post("/api/auth/register").send({
      role: "NGO",
      name: "Test Hope NGO",
      email: "test-hope@example.com",
      password: "password123",
      address: "Jinnah Colony",
      lat: 31.4287,
      lng: 73.0791,
    });
    expect(ngo1Reg.status).toBe(201);
    ngo1Token = ngo1Reg.body.token;

    const ngo2Reg = await request(app).post("/api/auth/register").send({
      role: "NGO",
      name: "Test Roshni NGO",
      email: "test-roshni@example.com",
      password: "password123",
      address: "Kohinoor City",
      lat: 31.4153,
      lng: 73.1165,
    });
    expect(ngo2Reg.status).toBe(201);
    ngo2Token = ngo2Reg.body.token;
  });

  it("2. Donor creates a listing of 20; NGO sees it in GET /listings", async () => {
    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const createRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        title: "20 Fresh Bakery Meals",
        description: "Assorted bread and pastries",
        category: "bakery",
        allergens: ["gluten"],
        unit: "meals",
        quantityTotal: 20,
        pickupAddress: "Faisalabad Center",
        deadline,
      });

    expect(createRes.status).toBe(201);
    listingId = createRes.body.listing.id;
    expect(createRes.body.listing.status).toBe("AVAILABLE");
    expect(createRes.body.listing.quantityAvailable).toBe(20);

    const feedRes = await request(app)
      .get("/api/listings")
      .set("Authorization", `Bearer ${ngo1Token}`);

    expect(feedRes.status).toBe(200);
    const found = feedRes.body.listings.find((l: { id: string }) => l.id === listingId);
    expect(found).toBeTruthy();
    expect(found.distanceKm).toBeTypeOf("number");
  });

  it("3. NGO reserves 20; listing becomes RESERVED; donor gets notification & pickup code", async () => {
    const reserveRes = await request(app)
      .post(`/api/listings/${listingId}/reserve`)
      .set("Authorization", `Bearer ${ngo1Token}`)
      .send({ quantity: 20 });

    expect(reserveRes.status).toBe(201);
    reservationId = reserveRes.body.reservation.id;
    expect(reserveRes.body.reservation.pickupCode).toMatch(/^\d{4}$/);
    expect(reserveRes.body.listing.status).toBe("RESERVED");
    expect(reserveRes.body.listing.quantityAvailable).toBe(0);

    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${donorToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unreadCount).toBeGreaterThanOrEqual(1);
    expect(notifRes.body.notifications[0].message).toContain("reserved 20 meals");
  });

  it("4. Race test: two NGOs reserve 10 each from 15 available simultaneously", async () => {
    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const createRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        title: "Race Test Meals",
        category: "cooked",
        unit: "meals",
        quantityTotal: 15,
        pickupAddress: "Faisalabad Center",
        deadline,
      });

    const raceListingId = createRes.body.listing.id;

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/listings/${raceListingId}/reserve`)
        .set("Authorization", `Bearer ${ngo1Token}`)
        .send({ quantity: 10 }),
      request(app)
        .post(`/api/listings/${raceListingId}/reserve`)
        .set("Authorization", `Bearer ${ngo2Token}`)
        .send({ quantity: 10 }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const updated = await prisma.listing.findUniqueOrThrow({
      where: { id: raceListingId },
    });
    expect(updated.quantityAvailable).toBe(5);
    expect(updated.quantityAvailable).toBeGreaterThanOrEqual(0);
  });

  it("5. Collect flips reservation and listing to COLLECTED", async () => {
    const collectRes = await request(app)
      .patch(`/api/reservations/${reservationId}/collect`)
      .set("Authorization", `Bearer ${ngo1Token}`)
      .send({});

    expect(collectRes.status).toBe(200);
    expect(collectRes.body.reservation.status).toBe("COLLECTED");

    const detailRes = await request(app)
      .get(`/api/listings/${listingId}`)
      .set("Authorization", `Bearer ${donorToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.listing.status).toBe("COLLECTED");
  });

  it("6. Expiry: past deadline listing becomes EXPIRED via runExpiry() and disappears from feed", async () => {
    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const createRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        title: "Expiring Soon Soup",
        category: "cooked",
        unit: "meals",
        quantityTotal: 8,
        pickupAddress: "Faisalabad Center",
        deadline,
      });

    const expListingId = createRes.body.listing.id;

    await prisma.listing.update({
      where: { id: expListingId },
      data: { deadline: new Date(Date.now() - 60_000) },
    });

    const { expiredListings } = await runExpiry();
    expect(expiredListings).toBeGreaterThanOrEqual(1);

    const dbListing = await prisma.listing.findUniqueOrThrow({
      where: { id: expListingId },
    });
    expect(dbListing.status).toBe("EXPIRED");

    const feedRes = await request(app)
      .get("/api/listings")
      .set("Authorization", `Bearer ${ngo1Token}`);
    const found = feedRes.body.listings.find(
      (l: { id: string }) => l.id === expListingId
    );
    expect(found).toBeUndefined();

    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${donorToken}`);
    const hasExpiredNotif = notifRes.body.notifications.some(
      (n: { type: string }) => n.type === "expired"
    );
    expect(hasExpiredNotif).toBe(true);
  });

  it("7. AI fallback: POST /ai/parse-listing without API key returns valid fields and source: fallback", async () => {
    const aiRes = await request(app)
      .post("/api/ai/parse-listing")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({ text: "20 meals, baked this morning" });

    expect(aiRes.status).toBe(200);
    expect(aiRes.body.source).toBe("fallback");
    expect(aiRes.body.quantity).toBe(20);
    expect(aiRes.body.category).toBe("bakery");
    expect(aiRes.body.suggestedDeadline).toBeTruthy();
  });
});
