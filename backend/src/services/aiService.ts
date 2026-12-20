import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { config } from "../config";
import { FOOD_CATEGORIES, type FoodCategory } from "../lib/statuses";

const parsedListingSchema = z.object({
  title: z.string().trim().min(1).max(120),
  quantity: z.coerce.number().int().min(1).max(5000),
  unit: z.string().trim().min(1).max(40).default("meals"),
  category: z.enum(FOOD_CATEGORIES).catch("other"),
  allergens: z.array(z.string().trim().min(1)).default([]),
  description: z.string().trim().max(500).default(""),
  hours_safe: z.coerce.number().transform((n) => Math.min(24, Math.max(1, Math.round(n)))),
  safety_note: z.string().trim().max(300).default("Keep stored properly and verify freshness before pickup."),
});

export interface ParsedListingResult {
  title: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
  allergens: string[];
  description: string;
  hours_safe: number;
  safety_note: string;
  suggestedDeadline: string;
  source: "ai" | "fallback";
}

export interface ImpactStats {
  mealsRescued: number;
  donors: number;
  ngos: number;
  totalListings: number;
  collectedReservations: number;
  expiredListings: number;
}

export const AI_TIMEOUT_MS = 8_000;

let cachedImpactSummary: {
  text: string;
  source: "ai" | "fallback";
  expiresAt: number;
} | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Gemini API timed out after ${ms}ms`));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function askLLM(
  system: string,
  userText: string,
  opts: { json?: boolean; timeoutMs?: number } = {}
): Promise<string | null> {
  const apiKey = (process.env.GEMINI_API_KEY ?? config.geminiApiKey).trim();
  if (!apiKey) {
    return null;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const res = await withTimeout(
      ai.models.generateContent({
        model: config.geminiModel,
        contents: userText,
        config: {
          systemInstruction: system,
          maxOutputTokens: 600,
          temperature: 0.2,
          ...(opts.json ? { responseMimeType: "application/json" } : {}),
        },
      }),
      opts.timeoutMs ?? AI_TIMEOUT_MS
    );
    return res.text?.trim() || null;
  } catch (err) {
    console.warn("Gemini API call failed, using fallback:", err);
    return null;
  }
}

function stripCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function fallbackParseListing(text: string): Omit<ParsedListingResult, "suggestedDeadline" | "source"> {
  const cleaned = text.trim();
  const match = cleaned.match(/\b(\d+)\b/);
  const quantity = match ? Math.min(5000, Math.max(1, parseInt(match[1], 10))) : 10;

  const lower = cleaned.toLowerCase();
  let category: FoodCategory = "other";
  if (/(bread|cake|pastry|pastries|bakery|baked|bake|croissant|muffin|bun|loaf)/.test(lower)) {
    category = "bakery";
  } else if (/(rice|biryani|curry|cooked|stew|pasta|chicken|nihari|pulao)/.test(lower)) {
    category = "cooked";
  } else if (/(pack|packaged|boxed|canned|sealed|bottle|snack)/.test(lower)) {
    category = "packaged";
  } else if (/(fruit|veg|vegetable|produce|salad|apple|banana|tomato)/.test(lower)) {
    category = "produce";
  }

  const hoursByCategory: Record<FoodCategory, number> = {
    cooked: 4,
    bakery: 8,
    packaged: 24,
    produce: 12,
    other: 6,
  };

  const hours_safe = hoursByCategory[category];
  const title = cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned || "Surplus food";

  return {
    title,
    quantity,
    unit: "meals",
    category,
    allergens: [],
    description: cleaned,
    hours_safe,
    safety_note: `Estimated ${hours_safe}h pickup window for ${category} items. Please store at safe temperature and inspect before handover.`,
  };
}

export async function parseListing(text: string): Promise<ParsedListingResult> {
  const now = new Date();
  const system = `You help restaurants and bakeries list surplus food for donation. Return ONLY valid JSON, no markdown, no extra text, exactly this shape: {"title": string, "quantity": number, "unit": string, "category": "cooked"|"bakery"|"packaged"|"produce"|"other", "allergens": string[], "description": string, "hours_safe": number, "safety_note": string}. hours_safe is how many hours from now the food stays safe to eat, based on food type and when it was prepared. Be conservative. Never claim the food is guaranteed safe. Current time: ${now.toISOString()}.`;

  const raw = await askLLM(system, text, { json: true });

  if (raw) {
    try {
      const parsed = JSON.parse(stripCodeFences(raw));
      const validated = parsedListingSchema.parse(parsed);
      const suggestedDeadline = new Date(
        now.getTime() + validated.hours_safe * 60 * 60 * 1000
      ).toISOString();
      return {
        ...validated,
        suggestedDeadline,
        source: "ai",
      };
    } catch (err) {
      console.warn("AI JSON parse/validation failed, using fallback:", err);
    }
  }

  const fb = fallbackParseListing(text);
  const suggestedDeadline = new Date(
    now.getTime() + fb.hours_safe * 60 * 60 * 1000
  ).toISOString();

  return {
    ...fb,
    suggestedDeadline,
    source: "fallback",
  };
}

export async function impactSummary(
  stats: ImpactStats
): Promise<{ text: string; source: "ai" | "fallback" }> {
  const now = Date.now();
  if (cachedImpactSummary && cachedImpactSummary.expiresAt > now) {
    return {
      text: cachedImpactSummary.text,
      source: cachedImpactSummary.source,
    };
  }

  const system =
    "Write a warm 2 to 3 sentence impact report for a food rescue platform. Use only the numbers provided. Do not invent figures.";
  const prompt = `Stats: ${JSON.stringify(stats)}`;

  const aiText = await askLLM(system, prompt, { json: false });
  if (aiText) {
    cachedImpactSummary = { text: aiText, source: "ai", expiresAt: now + 60_000 };
    return { text: aiText, source: "ai" };
  }

  const fallbackText = `FoodLoop has helped rescue ${stats.mealsRescued} meals across ${stats.collectedReservations} completed pickups, connecting ${stats.donors} local donors with ${stats.ngos} community NGOs. Together, our network is turning surplus food into timely support for neighbors in need.`;
  cachedImpactSummary = {
    text: fallbackText,
    source: "fallback",
    expiresAt: now + 60_000,
  };
  return { text: fallbackText, source: "fallback" };
}
