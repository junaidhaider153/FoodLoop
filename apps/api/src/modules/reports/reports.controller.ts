import { Controller, Get, Query, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { AppException } from "../../common/app-exception.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { ReportsService } from "./reports.service.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateOptionalUuid(val?: string): string | undefined {
  if (!val || val.trim() === "") return undefined;
  const trimmed = val.trim();
  if (!UUID_RE.test(trimmed)) {
    throw new AppException(422, "VALIDATION_ERROR", "organizationId must be a valid UUID.");
  }
  return trimmed;
}

@ApiTags("reports-and-analytics")
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get("reports/donations")
  @ApiOperation({
    summary:
      "PFA Schedule I/II export (CSV or JSON) for COMPLETED rescues across inclusive Asia/Karachi calendar days",
  })
  async exportDonationsReport(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
    @Query("format") format?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("organizationId") organizationId?: string
  ) {
    const mode = (format ?? "csv").toLowerCase();
    if (mode !== "csv" && mode !== "json") {
      throw new AppException(422, "VALIDATION_ERROR", "format must be 'csv' or 'json'.");
    }

    const report = await this.reportsService.buildPfaScheduleExport(user, {
      from,
      to,
      organizationId: validateOptionalUuid(organizationId),
    });

    res.setHeader(
      "X-FoodLoop-Gazette-Columns-Verified",
      String(report.columnsVerifiedAgainstGazette)
    );

    if (mode === "json") {
      res.status(200).json({
        from: report.from,
        to: report.to,
        timezone: report.timezone,
        columns: report.columns,
        columnsVerifiedAgainstGazette: report.columnsVerifiedAgainstGazette,
        disclaimer: report.disclaimer,
        rowCount: report.rowCount,
        rows: report.rows,
      });
      return;
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="foodloop-pfa-schedule-${report.from}-to-${report.to}.csv"`
    );
    res.status(200).send(report.csv);
  }

  @Get("analytics/impact")
  @ApiOperation({
    summary: "Completed-only rescued-food impact totals strictly grouped by quantityUnit (ADR-013)",
  })
  getImpactAnalytics(
    @CurrentUser() user: AuthenticatedUser,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("organizationId") organizationId?: string
  ) {
    return this.reportsService.getCompletedImpactAnalytics(user, {
      from,
      to,
      organizationId: validateOptionalUuid(organizationId),
    });
  }
}
