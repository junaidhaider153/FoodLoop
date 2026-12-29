import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./database/drizzle/schema.ts",
  out: "./database/migrations",
  extensionsFilters: ["postgis"],
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://foodloop:foodloop_dev@localhost:5432/foodloop",
  },
});
