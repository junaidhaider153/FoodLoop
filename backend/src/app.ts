import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config";
import { errorHandler } from "./middleware/error";
import { authRouter } from "./routes/auth";
import { aiRouter } from "./routes/ai";
import { cronRouter } from "./routes/cron";
import { listingsRouter } from "./routes/listings";
import { reservationsRouter } from "./routes/reservations";
import { notificationsRouter } from "./routes/notifications";
import { statsRouter } from "./routes/stats";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: config.clientOrigins,
      credentials: true,
    })
  );
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/cron", cronRouter);
  app.use("/api/listings", listingsRouter);
  app.use("/api/reservations", reservationsRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/stats", statsRouter);

  app.use(errorHandler);
  return app;
}

export const app = createApp();
export default app;
