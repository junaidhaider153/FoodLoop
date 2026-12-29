import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import { ApiExceptionFilter } from "./common/api-exception.filter.js";
import { correlationIdMiddleware } from "./common/correlation-id.middleware.js";

export function configureApiApp(app: INestApplication): void {
  app.setGlobalPrefix("api/v1");
  app.use(cookieParser());
  app.use(correlationIdMiddleware);
  app.useGlobalFilters(new ApiExceptionFilter());
}
