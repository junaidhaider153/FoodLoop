import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

/**
 * FoodLoop Gate G3 Load & Spike Test (T3.6)
 *
 * Usage:
 *   k6 run -e BASE_URL=http://127.0.0.1:4000 \
 *          -e NGO_TOKENS='["jwt1","jwt2",...]' \
 *          -e DONATION_IDS='["uuid1","uuid2",...]' \
 *          tests/load/k6-spike.js
 */
const unexpectedErrors = new Counter("unexpected_http_500");

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:4000";
const NGO_TOKENS = JSON.parse(__ENV.NGO_TOKENS || "[]");
const DONATION_IDS = JSON.parse(__ENV.DONATION_IDS || "[]");

export const options = {
  scenarios: {
    nearby_discovery_spike: {
      executor: "ramping-vus",
      exec: "nearbySpike",
      startVUs: 5,
      stages: [
        { duration: "10s", target: 25 },
        { duration: "15s", target: 25 },
        { duration: "5s", target: 0 },
      ],
    },
    reservation_contention_spike: {
      executor: "per-vu-iterations",
      exec: "reserveSpike",
      vus: 25,
      iterations: 5,
      maxDuration: "30s",
    },
  },
  thresholds: {
    unexpected_http_500: ["count==0"],
    "http_req_duration{endpoint:nearby}": ["p(95)<500"],
    "http_req_duration{endpoint:reserve}": ["p(95)<800"],
  },
};

function randomUuidV4() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function nearbySpike() {
  if (NGO_TOKENS.length === 0) return;
  const token = NGO_TOKENS[(__VU - 1) % NGO_TOKENS.length];
  const res = http.get(
    `${BASE_URL}/api/v1/donations/nearby?lat=31.5204&lng=74.3587&radiusMeters=15000&sort=nearest&pageSize=20`,
    {
      headers: { Authorization: `Bearer ${token}` },
      tags: { endpoint: "nearby" },
    }
  );
  if (res.status >= 500) unexpectedErrors.add(1);
  check(res, {
    "nearby returns 200 or 429": (r) => r.status === 200 || r.status === 429,
  });
}

export function reserveSpike() {
  if (NGO_TOKENS.length === 0 || DONATION_IDS.length === 0) return;
  const token = NGO_TOKENS[(__VU - 1) % NGO_TOKENS.length];
  const donationId = DONATION_IDS[(__VU + __ITER) % DONATION_IDS.length];
  const qty = 10 + ((__VU + __ITER) % 11); // 10..20 portions

  const res = http.post(
    `${BASE_URL}/api/v1/donations/${donationId}/reservations`,
    JSON.stringify({ requestedQuantity: qty }),
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Idempotency-Key": randomUuidV4(),
      },
      tags: { endpoint: "reserve" },
    }
  );
  if (res.status === 500) unexpectedErrors.add(1);
  check(res, {
    "reserve returns deterministic 201/409/503": (r) =>
      r.status === 201 || r.status === 409 || r.status === 503,
  });
}
