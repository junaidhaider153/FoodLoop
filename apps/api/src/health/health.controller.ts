import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type pg from "pg";
import { DATABASE_POOL } from "../database/database.module.js";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  @Get("live")
  @ApiOperation({ summary: "Liveness probe" })
  live(): { status: "ok"; timestamp: string } {
    return {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
  }

  @Get("ready")
  @ApiOperation({ summary: "Readiness probe (PostgreSQL connectivity)" })
  async ready(): Promise<{ status: "ok"; checks: { postgres: "up" } }> {
    try {
      await this.pool.query("SELECT 1");
      return {
        status: "ok",
        checks: { postgres: "up" },
      };
    } catch {
      throw new ServiceUnavailableException({
        error: {
          code: "INTERNAL_ERROR",
          message: "Database readiness check failed.",
        },
      });
    }
  }
}
