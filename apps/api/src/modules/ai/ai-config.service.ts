import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Injectable } from "@nestjs/common";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveAgentYamlPath(): string {
  const candidates = [
    process.env.FOODLOOP_CONFIGS_DIR
      ? path.resolve(process.env.FOODLOOP_CONFIGS_DIR, "agent.yaml")
      : null,
    path.resolve(__dirname, "../../../../../configs/agent.yaml"),
    path.resolve(process.cwd(), "configs/agent.yaml"),
  ].filter((p): p is string => Boolean(p));

  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0]!;
}

export interface AgentPolicyConfig {
  yamlDefaultEnabled: boolean;
  requiresExplicitOrgOptIn: boolean;
  capabilities: {
    bilingualListingDraftExtractor: boolean;
    expiryRiskOutreachTriage: boolean;
    foodSafetyCertification: false;
    allergenAbsenceGuarantee: false;
    autonomousReservationMutation: false;
  };
  guardrails: {
    allMcpToolsReadOnly: true;
    requireHumanConfirmationBeforeWrite: true;
    maxToolSteps: number;
    promptPiiScrubbing: true;
    fallbackOnLlmError: "deterministic_form";
  };
}

function parseBool(raw: string, key: string): boolean | null {
  const match = raw.match(new RegExp(`^\\s*${key}:\\s*(true|false)\\b`, "m"));
  if (!match?.[1]) return null;
  return match[1] === "true";
}

function parseIntKey(raw: string, key: string): number | null {
  const match = raw.match(new RegExp(`^\\s*${key}:\\s*(\\d+)\\b`, "m"));
  if (!match?.[1]) return null;
  return Number(match[1]);
}

@Injectable()
export class AiConfigService {
  readonly policy: AgentPolicyConfig;

  constructor() {
    const raw = fs.readFileSync(resolveAgentYamlPath(), "utf8");

    const foodSafetyCertification = parseBool(raw, "food_safety_certification");
    const allergenAbsenceGuarantee = parseBool(raw, "allergen_absence_guarantee");
    const autonomousReservationMutation = parseBool(raw, "autonomous_reservation_mutation");
    const allMcpToolsReadOnly = parseBool(raw, "all_mcp_tools_read_only");
    const requireHumanConfirmation = parseBool(raw, "require_human_confirmation_before_write");
    const promptPiiScrubbing = parseBool(raw, "prompt_pii_scrubbing");
    const maxToolSteps = parseIntKey(raw, "max_tool_steps") ?? 3;

    if (
      foodSafetyCertification !== false ||
      allergenAbsenceGuarantee !== false ||
      autonomousReservationMutation !== false ||
      allMcpToolsReadOnly !== true ||
      requireHumanConfirmation !== true ||
      promptPiiScrubbing !== true ||
      maxToolSteps < 1 ||
      maxToolSteps > 3
    ) {
      throw new Error(
        "configs/agent.yaml violates non-negotiable Phase 4 AI safety guardrails (ADR-012)."
      );
    }

    this.policy = {
      yamlDefaultEnabled: parseBool(raw, "enabled") === true,
      requiresExplicitOrgOptIn: parseBool(raw, "requires_explicit_org_opt_in") !== false,
      capabilities: {
        bilingualListingDraftExtractor: parseBool(raw, "bilingual_listing_draft_extractor") !== false,
        expiryRiskOutreachTriage: parseBool(raw, "expiry_risk_outreach_triage") !== false,
        foodSafetyCertification: false,
        allergenAbsenceGuarantee: false,
        autonomousReservationMutation: false,
      },
      guardrails: {
        allMcpToolsReadOnly: true,
        requireHumanConfirmationBeforeWrite: true,
        maxToolSteps,
        promptPiiScrubbing: true,
        fallbackOnLlmError: "deterministic_form",
      },
    };
  }

  /**
   * configs/agent.yaml stays safe-off (`enabled: false`) in the repo;
   * operators explicitly activate runtime AI via `AI_ASSISTANT_ENABLED=true`.
   */
  isRuntimeEnabled(): boolean {
    if (process.env.AI_ASSISTANT_ENABLED === "true") return true;
    if (process.env.AI_ASSISTANT_ENABLED === "false") return false;
    return this.policy.yamlDefaultEnabled;
  }

  isProviderConfigured(): boolean {
    return Boolean(
      (process.env.AI_PROVIDER_API_KEY && process.env.AI_PROVIDER_API_KEY.trim().length > 0) ||
        (process.env.AI_PROVIDER_BASE_URL && process.env.AI_PROVIDER_BASE_URL.trim().length > 0)
    );
  }

  getProviderConfig(): { baseURL: string; apiKey: string; model: string } | null {
    if (!this.isProviderConfigured()) return null;
    return {
      baseURL: (process.env.AI_PROVIDER_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
      apiKey: process.env.AI_PROVIDER_API_KEY || "local-ollama-no-key",
      model: process.env.AI_MODEL || "gpt-4o-mini",
    };
  }
}
