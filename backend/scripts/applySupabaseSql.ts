import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

async function main() {
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) {
    throw new Error("DIRECT_URL is not set in backend/.env");
  }

  const sqlPath = path.resolve(__dirname, "../../supabase/setup.sql");
  const rawSql = fs.readFileSync(sqlPath, "utf-8");

  const statements = rawSql
    .split(";")
    .map((s) =>
      s
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim()
    )
    .filter(Boolean);

  const prisma = new PrismaClient({
    datasourceUrl: directUrl,
  });

  try {
    for (const stmt of statements) {
      await prisma.$executeRawUnsafe(stmt);
    }
    console.log(`Applied ${statements.length} SQL statements from supabase/setup.sql`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Failed to apply Supabase SQL:", err);
  process.exit(1);
});
