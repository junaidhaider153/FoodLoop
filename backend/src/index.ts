import { createApp } from "./app";
import { config } from "./config";
import { prisma } from "./db";

async function start() {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    console.error(
      "Database connection failed on startup. Check DATABASE_URL, DIRECT_URL, and your database password in backend/.env."
    );
    process.exit(1);
  }

  const app = createApp();

  app.listen(config.port, () => {
    console.log(`FoodLoop API listening on http://localhost:${config.port}`);
  });
}

if (!process.env.VERCEL) {
  void start();
}
