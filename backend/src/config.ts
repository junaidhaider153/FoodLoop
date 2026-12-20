import dotenv from "dotenv";

dotenv.config();

const nodeEnv = process.env.NODE_ENV || "development";
const rawJwtSecret = (process.env.JWT_SECRET || "").trim();

if (
  nodeEnv === "production" &&
  (!rawJwtSecret || rawJwtSecret === "change-me-in-production")
) {
  throw new Error(
    "Fatal: JWT_SECRET must be set to a strong, non-default value in production."
  );
}

const rawOrigins = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const clientOrigins = rawOrigins
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

export const config = {
  nodeEnv,
  port: Number(process.env.PORT) || 4000,
  databaseUrl: process.env.DATABASE_URL || "",
  directUrl: process.env.DIRECT_URL || "",
  jwtSecret: rawJwtSecret || "change-me-in-production",
  clientOrigins,
  cronSecret: process.env.CRON_SECRET || "",
  supabaseUrl: process.env.SUPABASE_URL || "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
};
