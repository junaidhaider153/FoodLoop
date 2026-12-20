import { execSync } from "child_process";
import path from "path";
import express from "express";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const { generateContentMock, testDatabaseUrl, testDirectUrl } = vi.hoisted(
  () => {
    const dotenv = require("dotenv");
    const pathMod = require("path");
    dotenv.config({ path: pathMod.resolve(__dirname, "../.env") });

    const baseDb =
      process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "";
    const baseDirect =
      process.env.TEST_DIRECT_URL || process.env.DIRECT_URL || baseDb;

    const makeUrl = (u: string) => {
      if (!u) return "";
      const parsed = new URL(u);
      parsed.searchParams.set("schema", "test_v2");
      return parsed.toString();
    };

    const dbUrl = makeUrl(baseDb);
    const directUrl = makeUrl(baseDirect);

    if (dbUrl) process.env.DATABASE_URL = dbUrl;
    if (directUrl) process.env.DIRECT_URL = directUrl;
    process.env.JWT_SECRET = "test-secret-key";
    process.env.CRON_SECRET = "test-cron-secret";
    process.env.CLIENT_ORIGIN =
      "http://localhost:5173, https://preview.foodloop.app/";
    process.env.SUPABASE_URL = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    process.env.GEMINI_API_KEY = "";

    return {
      generateContentMock: vi.fn(),
      testDatabaseUrl: dbUrl,
      testDirectUrl: directUrl,
    };
  }
);

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: generateContentMock,
    };
  },
}));

import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { getBoundingBox, haversineKm } from "../src/lib/geo";
import { emitBroadcast, emitToUser } from "../src/lib/realtime";
import { createRateLimiter } from "../src/middleware/rateLimit";
import {
  AI_TIMEOUT_MS,
  impactSummary,
  parseListing,
} from "../src/services/aiService";
import * as expiryJob from "../src/services/expiryJob";

const hasDb = Boolean(testDatabaseUrl && testDirectUrl);
const app = createApp();

describe("FoodLoop v2.0 unit & HTTP hardening", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    generateContentMock.mockReset();
    process.env.GEMINI_API_KEY = "";
    process.env.CRON_SECRET = "test-cron-secret";
    process.env.NODE_ENV = "test";
  });

  it("returns 200 on /api/health with helmet headers and multi-origin CORS", async () => {
    const allowed = await request(app)
      .get("/api/health")
      .set("Origin", "https://preview.foodloop.app");

    expect(allowed.status).toBe(200);
    expect(allowed.body).toEqual({ ok: true });
    expect(allowed.headers["x-content-type-options"]).toBe("nosniff");
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "https://preview.foodloop.app"
    );

    const disallowed = await request(app)
      .get("/api/health")
      .set("Origin", "https://evil.example.com");

    expect(disallowed.status).toBe(200);
    expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("protects GET /api/cron/expire with Bearer CRON_SECRET", async () => {
    const missing = await request(app).get("/api/cron/expire");
    expect(missing.status).toBe(401);

    const wrong = await request(app)
      .get("/api/cron/expire")
      .set("Authorization", "Bearer wrong-secret");
    expect(wrong.status).toBe(401);

    const runExpirySpy = vi.spyOn(expiryJob, "runExpiry").mockResolvedValue({
      expiredListings: 1,
      expiredReservations: 2,
      remindersSent: 3,
    });

    const okRes = await request(app)
      .get("/api/cron/expire")
      .set("Authorization", "Bearer test-cron-secret");

    expect(okRes.status).toBe(200);
    expect(runExpirySpy).toHaveBeenCalledTimes(1);
    expect(okRes.body).toMatchObject({
      ok: true,
      expiredListings: 1,
      expiredReservations: 2,
      remindersSent: 3,
    });
    expect(typeof okRes.body.timestamp).toBe("string");
  });

  it("sets Edge Cache-Control header on GET /api/stats/impact", async () => {
    const userTarget = prisma.user as unknown as Record<string, unknown>;
    const listingTarget = prisma.listing as unknown as Record<string, unknown>;
    const resTarget = prisma.reservation as unknown as Record<string, unknown>;

    const origUserCount = userTarget.count;
    const origListingCount = listingTarget.count;
    const origResFindMany = resTarget.findMany;

    userTarget.count = vi.fn().mockResolvedValue(2);
    listingTarget.count = vi.fn().mockResolvedValue(4);
    resTarget.findMany = vi.fn().mockResolvedValue([
      { quantity: 12, listing: { category: "bakery" } },
      { quantity: 8, listing: { category: "cooked" } },
    ]);

    try {
      const res = await request(app).get("/api/stats/impact");

      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe(
        "public, s-maxage=60, stale-while-revalidate=120"
      );
      expect(res.body.mealsRescued).toBe(20);
      expect(res.body.collectedReservations).toBe(2);
      expect(res.body.summarySource).toBe("fallback");
    } finally {
      userTarget.count = origUserCount;
      listingTarget.count = origListingCount;
      resTarget.findMany = origResFindMany;
    }
  });

  it("returns 200 zeroed fallback on GET /api/stats/impact when DB is unavailable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const userTarget = prisma.user as unknown as Record<string, unknown>;
    const origUserCount = userTarget.count;
    userTarget.count = vi
      .fn()
      .mockRejectedValueOnce(new Error("Can't reach database server"));

    try {
      const res = await request(app).get("/api/stats/impact");

      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body.mealsRescued).toBe(0);
      expect(res.body.donors).toBe(0);
      expect(res.body.ngos).toBe(0);
      expect(res.body.summarySource).toBe("fallback");
      expect(res.body.byCategory).toHaveLength(5);
    } finally {
      userTarget.count = origUserCount;
    }
  });

  it("computes accurate geo bounding boxes and clamps pole/antimeridian edges", () => {
    const box = getBoundingBox(31.4504, 73.135, 10);

    // Nearby point (~1.2 km away) must be inside bounding box
    expect(haversineKm(31.4504, 73.135, 31.46, 73.14)).toBeLessThanOrEqual(10);
    expect(31.46).toBeGreaterThanOrEqual(box.minLat);
    expect(31.46).toBeLessThanOrEqual(box.maxLat);
    expect(73.14).toBeGreaterThanOrEqual(box.minLng);
    expect(73.14).toBeLessThanOrEqual(box.maxLng);

    // Far point (~50 km away) must be outside bounding box
    expect(haversineKm(31.4504, 73.135, 31.9, 73.135)).toBeGreaterThan(10);
    expect(31.9).toBeGreaterThan(box.maxLat);

    // Pole clamping
    const poleBox = getBoundingBox(89.9, 10, 50);
    expect(poleBox.maxLat).toBe(90);
    expect(poleBox.minLng).toBe(-180);
    expect(poleBox.maxLng).toBe(180);

    // Antimeridian clamping
    const datelineBox = getBoundingBox(0, 179.9, 50);
    expect(datelineBox.minLng).toBe(-180);
    expect(datelineBox.maxLng).toBe(180);
  });

  it("falls back deterministically when Gemini times out or rejects", async () => {
    process.env.GEMINI_API_KEY = "fake-test-key";
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    // Timeout case (hangs beyond AI_TIMEOUT_MS)
    vi.useFakeTimers();
    generateContentMock.mockImplementation(() => new Promise(() => {}));

    const parsePromise = parseListing("20 meals, baked this morning");
    await vi.advanceTimersByTimeAsync(AI_TIMEOUT_MS + 100);
    const parsed = await parsePromise;

    expect(generateContentMock).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "Gemini API call failed, using fallback:",
      expect.objectContaining({
        message: `Gemini API timed out after ${AI_TIMEOUT_MS}ms`,
      })
    );
    expect(parsed.source).toBe("fallback");
    expect(parsed.quantity).toBe(20);
    expect(parsed.category).toBe("bakery");
    expect(parsed.suggestedDeadline).toBeTruthy();

    vi.useRealTimers();

    // Error rejection case on impactSummary (advance past 60s cache if set)
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 120_000);
    generateContentMock.mockRejectedValueOnce(new Error("429 quota exceeded"));

    const summary = await impactSummary({
      mealsRescued: 45,
      donors: 3,
      ngos: 2,
      totalListings: 6,
      collectedReservations: 4,
      expiredListings: 1,
    });

    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(summary.source).toBe("fallback");
    expect(summary.text).toContain("45 meals");
  });

  it("enforces JSON 429 rate limits outside test mode", async () => {
    const miniApp = express();
    miniApp.use(
      "/limited",
      createRateLimiter({ limit: 2, message: "Rate limit exceeded" }),
      (_req, res) => res.json({ ok: true })
    );

    process.env.NODE_ENV = "development";

    const r1 = await request(miniApp).get("/limited");
    const r2 = await request(miniApp).get("/limited");
    const r3 = await request(miniApp).get("/limited");

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body).toEqual({ error: "Rate limit exceeded" });
    expect(r3.headers["ratelimit-limit"]).toBe("2");
    expect(r3.headers["ratelimit-remaining"]).toBe("0");
  });

  it("safely no-ops Realtime broadcasts when Supabase env vars are unset", async () => {
    await expect(
      emitBroadcast("listing:created", { id: "l1" })
    ).resolves.toBeUndefined();
    await expect(
      emitToUser("u1", "notification:new", { id: "n1" })
    ).resolves.toBeUndefined();
  });
});

describe.skipIf(!hasDb)("FoodLoop v2.0 DB integration (schema=test_v2)", () => {
  let donorToken = "";
  let ngoToken = "";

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

    const donorReg = await request(app).post("/api/auth/register").send({
      role: "DONOR",
      name: "V2 Bakery",
      businessType: "bakery",
      email: "v2-donor@example.com",
      password: "password123",
      address: "Faisalabad Center",
      lat: 31.4504,
      lng: 73.135,
    });
    donorToken = donorReg.body.token;

    const ngoReg = await request(app).post("/api/auth/register").send({
      role: "NGO",
      name: "V2 NGO",
      email: "v2-ngo@example.com",
      password: "password123",
      address: "Faisalabad Center",
      lat: 31.4504,
      lng: 73.135,
    });
    ngoToken = ngoReg.body.token;
  }, 30_000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("stamps reminderSentAt so repeated /api/cron/expire runs never duplicate reminders", async () => {
    const deadlineSoon = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const createRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        title: "Reminder Test Bread",
        category: "bakery",
        unit: "meals",
        quantityTotal: 10,
        pickupAddress: "Faisalabad Center",
        deadline: deadlineSoon,
      });

    expect(createRes.status).toBe(201);
    const listingId = createRes.body.listing.id as string;

    const reserveRes = await request(app)
      .post(`/api/listings/${listingId}/reserve`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .send({ quantity: 5 });

    expect(reserveRes.status).toBe(201);
    const reservationId = reserveRes.body.reservation.id as string;

    const firstCron = await request(app)
      .get("/api/cron/expire")
      .set("Authorization", "Bearer test-cron-secret");

    expect(firstCron.status).toBe(200);
    expect(firstCron.body.ok).toBe(true);
    expect(firstCron.body.remindersSent).toBe(1);

    const dbReservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
    });
    expect(dbReservation.reminderSentAt).not.toBeNull();

    const secondCron = await request(app)
      .get("/api/cron/expire")
      .set("Authorization", "Bearer test-cron-secret");

    expect(secondCron.status).toBe(200);
    expect(secondCron.body.remindersSent).toBe(0);

    const ngoNotifs = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${ngoToken}`);
    const reminderNotifs = ngoNotifs.body.notifications.filter(
      (n: { message: string }) => n.message.includes("Reminder: Pickup")
    );
    expect(reminderNotifs).toHaveLength(1);
  }, 20_000);

  it("filters listings by geo bounding box and Haversine maxDistanceKm", async () => {
    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const nearRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        title: "Near Listing",
        category: "cooked",
        unit: "meals",
        quantityTotal: 10,
        pickupAddress: "Near Spot",
        lat: 31.46,
        lng: 73.14,
        deadline,
      });

    const farRes = await request(app)
      .post("/api/listings")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        title: "Far Listing",
        category: "cooked",
        unit: "meals",
        quantityTotal: 10,
        pickupAddress: "Far City",
        lat: 31.9,
        lng: 73.135,
        deadline,
      });

    const nearId = nearRes.body.listing.id as string;
    const farId = farRes.body.listing.id as string;

    const feedRes = await request(app)
      .get("/api/listings?maxDistanceKm=10&lat=31.4504&lng=73.135")
      .set("Authorization", `Bearer ${ngoToken}`);

    expect(feedRes.status).toBe(200);
    const ids = feedRes.body.listings.map((l: { id: string }) => l.id);
    expect(ids).toContain(nearId);
    expect(ids).not.toContain(farId);
  }, 20_000);

  it("returns DB-backed impact stats with Edge Cache-Control header", async () => {
    const statsRes = await request(app).get("/api/stats/impact");
    expect(statsRes.status).toBe(200);
    expect(statsRes.headers["cache-control"]).toBe(
      "public, s-maxage=60, stale-while-revalidate=120"
    );
    expect(statsRes.body.donors).toBeGreaterThanOrEqual(1);
    expect(statsRes.body.ngos).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(statsRes.body.byCategory)).toBe(true);
  });
});
