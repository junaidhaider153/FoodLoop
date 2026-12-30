import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import type { QuantityUnit } from "@foodloop/contracts";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveComplianceYamlPath(): string {
  const candidates = [
    process.env.FOODLOOP_CONFIGS_DIR
      ? path.resolve(process.env.FOODLOOP_CONFIGS_DIR, "compliance_punjab.yaml")
      : null,
    path.resolve(__dirname, "../../../../../configs/compliance_punjab.yaml"),
    path.resolve(process.cwd(), "configs/compliance_punjab.yaml"),
  ].filter((p): p is string => Boolean(p));

  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0]!;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface PunjabExportConfig {
  columns: string[];
  columnsVerifiedAgainstGazette: boolean;
  verifiedBadgeDisclaimer: string;
}

let cachedConfig: PunjabExportConfig | null = null;

/**
 * Loads Schedule I/II export column definitions directly from `configs/compliance_punjab.yaml`
 * (single source of truth; zero extra YAML parser dependencies required).
 */
export function loadPunjabExportConfig(): PunjabExportConfig {
  if (cachedConfig) return cachedConfig;

  const raw = fs.readFileSync(resolveComplianceYamlPath(), "utf8");
  const lines = raw.split(/\r?\n/);

  let columnsVerifiedAgainstGazette = false;
  let verifiedBadgeDisclaimer =
    "FoodLoop verified administrative registration records only; this does not imply PFA endorsement or per-listing food inspection.";
  const columns: string[] = [];
  let inColumns = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("columns_verified_against_gazette:")) {
      const val = trimmed.split(":")[1]?.split("#")[0]?.trim();
      columnsVerifiedAgainstGazette = val === "true";
    }
    if (trimmed.startsWith("verified_badge_disclaimer:")) {
      const match = line.match(/verified_badge_disclaimer:\s*"([^"]+)"/);
      if (match?.[1]) verifiedBadgeDisclaimer = match[1];
    }
    if (trimmed === "pfa_schedule_columns:") {
      inColumns = true;
      continue;
    }
    if (inColumns) {
      const itemMatch = line.match(/^\s+-\s+"([^"]+)"/);
      if (itemMatch?.[1]) {
        columns.push(itemMatch[1]);
      } else if (trimmed.length > 0 && !trimmed.startsWith("#")) {
        inColumns = false;
      }
    }
  }

  if (columns.length === 0) {
    throw new Error("Failed to load pfa_schedule_columns from configs/compliance_punjab.yaml");
  }

  cachedConfig = {
    columns,
    columnsVerifiedAgainstGazette,
    verifiedBadgeDisclaimer,
  };
  return cachedConfig;
}

/**
 * Neutralizes CSV formula injection (OWASP CSV Injection / DDE):
 * Any cell beginning with =, +, -, @, TAB, or CR (including after leading whitespace)
 * is prefixed with a single quote before RFC 4180 quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (/^[\t\r ]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n\t]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const pktDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Karachi",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const pktDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function formatPktDate(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  return pktDateFormatter.format(d); // YYYY-MM-DD
}

function formatPktDateTime(value: Date | string | null): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  const parts = pktDateTimeFormatter.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} PKT`;
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

function resolvePktQuarterDefaults(): { from: string; to: string } {
  const todayPkt = formatPktDate(new Date());
  const [yStr, mStr] = todayPkt.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const quarterStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const quarterEndMonth = quarterStartMonth + 2;
  const lastDay = new Date(Date.UTC(year, quarterEndMonth, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    from: `${year}-${pad(quarterStartMonth)}-01`,
    to: `${year}-${pad(quarterEndMonth)}-${pad(lastDay)}`,
  };
}

interface RawScheduleRow {
  reservation_id: string;
  handover_ts: Date | string;
  food_operator_name: string;
  food_operator_pfa_license: string | null;
  donor_organization_name: string;
  donor_organization_pcc_number: string | null;
  donor_organization_pfa_license: string | null;
  food_category: string;
  food_item_title: string;
  collected_quantity: string;
  quantity_unit: QuantityUnit;
  storage_condition: string;
  prepared_at: Date | string;
  food_expiry_at: Date | string;
  decision_reason: string | null;
  event_notes: string | null;
}

@Injectable()
export class ReportsService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  private resolveDateRange(fromParam?: string, toParam?: string): { from: string; to: string } {
    const defaults = resolvePktQuarterDefaults();
    const from = fromParam?.trim() || defaults.from;
    const to = toParam?.trim() || defaults.to;
    if (!isValidCalendarDate(from) || !isValidCalendarDate(to)) {
      throw new AppException(
        422,
        "VALIDATION_ERROR",
        "Date parameters 'from' and 'to' must be valid calendar dates in YYYY-MM-DD format."
      );
    }
    if (from > to) {
      throw new AppException(
        422,
        "VALIDATION_ERROR",
        "'from' date must be on or before 'to' date."
      );
    }
    return { from, to };
  }

  private resolveScopeClause(
    user: AuthenticatedUser,
    values: unknown[],
    requestedOrgId?: string
  ): string {
    const isAdmin = user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN";
    if (isAdmin) {
      if (requestedOrgId) {
        values.push(requestedOrgId);
        const idx = values.length;
        return `AND (d.donor_organization_id = $${idx}::uuid OR r.recipient_organization_id = $${idx}::uuid)`;
      }
      return "";
    }

    const orgIds = user.memberships.map((m) => m.organizationId);
    if (orgIds.length === 0) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only organization members or platform administrators may view reports and impact metrics."
      );
    }
    if (requestedOrgId && !orgIds.includes(requestedOrgId)) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "You do not have permission to access reports for another organization."
      );
    }

    const scopedIds = requestedOrgId ? [requestedOrgId] : orgIds;
    values.push(scopedIds);
    const idx = values.length;
    return `AND (d.donor_organization_id = ANY($${idx}::uuid[]) OR r.recipient_organization_id = ANY($${idx}::uuid[]))`;
  }

  /**
   * Generates PFA Schedule I/II export data strictly for COMPLETED reservations within
   * inclusive Asia/Karachi calendar dates (T3.4, ADR-011, ADR-013).
   */
  async buildPfaScheduleExport(
    user: AuthenticatedUser,
    params: { from?: string; to?: string; organizationId?: string }
  ) {
    const config = loadPunjabExportConfig();
    const { from, to } = this.resolveDateRange(params.from, params.to);
    const values: unknown[] = [from, to];
    const scopeClause = this.resolveScopeClause(user, values, params.organizationId);

    const res = await this.pool.query<RawScheduleRow>(
      `SELECT r.id AS reservation_id,
              COALESCE(r.recipient_confirmed_receipt_at, r.decision_at, r.updated_at) AS handover_ts,
              donor_org.legal_name AS food_operator_name,
              donor_org.pfa_license_number AS food_operator_pfa_license,
              recip_org.legal_name AS donor_organization_name,
              recip_org.pcc_registration_number AS donor_organization_pcc_number,
              recip_org.pfa_license_number AS donor_organization_pfa_license,
              fc.display_name AS food_category,
              d.title AS food_item_title,
              r.collected_quantity::text AS collected_quantity,
              r.quantity_unit,
              d.storage_condition,
              d.prepared_at,
              d.food_expiry_at,
              r.decision_reason,
              (
                SELECT string_agg(ce.notes, '; ' ORDER BY ce.happened_at ASC)
                FROM collection_events ce
                WHERE ce.reservation_id = r.id
                  AND ce.notes IS NOT NULL
                  AND length(trim(ce.notes)) > 0
              ) AS event_notes
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       JOIN food_categories fc ON fc.id = d.category_id
       JOIN organizations donor_org ON donor_org.id = d.donor_organization_id
       JOIN organizations recip_org ON recip_org.id = r.recipient_organization_id
       WHERE r.status = 'COMPLETED'
         AND (COALESCE(r.recipient_confirmed_receipt_at, r.decision_at, r.updated_at) AT TIME ZONE 'Asia/Karachi')::date
             BETWEEN $1::date AND $2::date
         ${scopeClause}
       ORDER BY handover_ts ASC, r.id ASC`,
      values
    );

    const rows: Record<string, string>[] = res.rows.map((r) => {
      const notes = [r.decision_reason, r.event_notes].filter((x) => x && x.trim().length > 0).join(" | ");
      const fullMap: Record<string, string> = {
        donation_date_pkt: formatPktDate(r.handover_ts),
        food_operator_name: r.food_operator_name,
        food_operator_pfa_license: r.food_operator_pfa_license ?? "",
        donor_organization_name: r.donor_organization_name,
        donor_organization_pcc_number: r.donor_organization_pcc_number ?? "",
        donor_organization_pfa_license: r.donor_organization_pfa_license ?? "",
        food_category: r.food_category,
        food_item_title: r.food_item_title,
        collected_quantity: r.collected_quantity,
        quantity_unit: r.quantity_unit,
        storage_condition: r.storage_condition,
        prepared_at_pkt: formatPktDateTime(r.prepared_at),
        food_expiry_at_pkt: formatPktDateTime(r.food_expiry_at),
        handover_verified_at_pkt: formatPktDateTime(r.handover_ts),
        discrepancy_or_notes: notes,
      };
      const projected: Record<string, string> = {};
      for (const col of config.columns) {
        projected[col] = fullMap[col] ?? "";
      }
      return projected;
    });

    const csvLines: string[] = [
      config.columns.map(sanitizeCsvCell).join(","),
      ...rows.map((row) => config.columns.map((col) => sanitizeCsvCell(row[col])).join(",")),
    ];

    return {
      from,
      to,
      timezone: "Asia/Karachi",
      columns: config.columns,
      columnsVerifiedAgainstGazette: config.columnsVerifiedAgainstGazette,
      disclaimer: config.columnsVerifiedAgainstGazette
        ? config.verifiedBadgeDisclaimer
        : "Provisional PFA Schedule I/II export columns sourced from configs/compliance_punjab.yaml (pending V0.2 gazette confirmation). " +
          config.verifiedBadgeDisclaimer,
      rowCount: rows.length,
      rows,
      csv: `${csvLines.join("\r\n")}\r\n`,
    };
  }

  /**
   * Completed-only impact metrics strictly grouped by `quantityUnit` (ADR-013, T-14).
   * Incompatible units (e.g. kg vs portion) are NEVER summed together.
   */
  async getCompletedImpactAnalytics(
    user: AuthenticatedUser,
    params: { from?: string; to?: string; organizationId?: string }
  ) {
    const hasDates = Boolean(params.from || params.to);
    const values: unknown[] = [];
    let dateClause = "";
    let rangeFrom: string | null = null;
    let rangeTo: string | null = null;

    if (hasDates) {
      const { from, to } = this.resolveDateRange(params.from, params.to);
      rangeFrom = from;
      rangeTo = to;
      values.push(from, to);
      dateClause = `AND (COALESCE(r.recipient_confirmed_receipt_at, r.decision_at, r.updated_at) AT TIME ZONE 'Asia/Karachi')::date BETWEEN $1::date AND $2::date`;
    }

    const scopeClause = this.resolveScopeClause(user, values, params.organizationId);

    const res = await this.pool.query<{
      quantity_unit: QuantityUnit;
      total_collected: string;
      completed_count: number;
    }>(
      `SELECT r.quantity_unit,
              COALESCE(SUM(r.collected_quantity), 0)::numeric(12,3)::text AS total_collected,
              COUNT(*)::int AS completed_count
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       WHERE r.status = 'COMPLETED'
         ${dateClause}
         ${scopeClause}
       GROUP BY r.quantity_unit
       ORDER BY r.quantity_unit ASC`,
      values
    );

    const totalsByUnit = res.rows.map((r) => ({
      quantityUnit: r.quantity_unit,
      totalCollected: r.total_collected,
      completedReservationsCount: r.completed_count,
    }));

    const completedReservationsCount = totalsByUnit.reduce(
      (acc, row) => acc + row.completedReservationsCount,
      0
    );

    return {
      from: rangeFrom,
      to: rangeTo,
      timezone: "Asia/Karachi",
      completedReservationsCount,
      totalsByUnit,
      unitIntegrityNote:
        "Primary rescued-food metrics count ONLY collected_quantity from COMPLETED reservations and strictly separate incompatible units.",
    };
  }
}
