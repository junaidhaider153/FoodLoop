export interface PiiScrubResult {
  scrubbedText: string;
  scrubbedCount: number;
  redactedTypes: string[];
}

interface RedactionRule {
  type: string;
  placeholder: string;
  pattern: RegExp;
}

const REDACTION_RULES: RedactionRule[] = [
  // Email addresses
  {
    type: "EMAIL",
    placeholder: "[REDACTED_EMAIL]",
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  },
  // Pakistani CNIC (13 digits, dashed or bare 5-7-1)
  {
    type: "CNIC",
    placeholder: "[REDACTED_CNIC]",
    pattern: /\b\d{5}[-\s]?\d{7}[-\s]?\d\b/g,
  },
  // Pakistani mobile & landline numbers (+92 3xx..., 0092..., 03xx-xxxxxxx, 042-xxxxxxxx)
  {
    type: "PHONE",
    placeholder: "[REDACTED_PHONE]",
    pattern:
      /(?:\+92|0092)[\s.-]?3\d{2}[\s.-]?\d{7}\b|\b03\d{2}[\s.-]?\d{7}\b|\b0(?:42|51|21|61|41|55)[\s.-]?\d{7,8}\b/g,
  },
  // GPS lat,lng coordinate pairs
  {
    type: "COORDINATES",
    placeholder: "[REDACTED_COORDS]",
    pattern: /\b-?(?:[1-8]?\d(?:\.\d{3,})|90(?:\.0{3,}))\s*,\s*-?(?:1[0-7]\d(?:\.\d{3,})|[1-9]?\d(?:\.\d{3,})|180(?:\.0{3,}))\b/g,
  },
  // Exact house / plot / street / flat address fragments (English & Roman Urdu)
  {
    type: "ADDRESS",
    placeholder: "[REDACTED_ADDRESS]",
    pattern:
      /\b(?:house|plot|flat|apt|apartment|shop|suite|street|st\.?|gali|makan|ghar|block|sector)\s*(?:no\.?|#)?\s*[A-Z0-9][A-Z0-9/-]{0,12}(?:\s*,?\s*(?:street|st\.?|gali|road|rd\.?|phase|block|sector)\s*[A-Z0-9/-]{1,12})*/gi,
  },
];

/**
 * Deterministically strips PII (emails, CNICs, Pakistani phone numbers, GPS coordinates,
 * and exact house/street address fragments) before any prompt is sent to an external LLM.
 * Enforces configs/agent.yaml -> guardrails.prompt_pii_scrubbing: true (ADR-012).
 */
export function scrubPromptPii(input: string): PiiScrubResult {
  let scrubbedText = input;
  let scrubbedCount = 0;
  const types = new Set<string>();

  for (const rule of REDACTION_RULES) {
    scrubbedText = scrubbedText.replace(rule.pattern, () => {
      scrubbedCount += 1;
      types.add(rule.type);
      return rule.placeholder;
    });
  }

  return {
    scrubbedText,
    scrubbedCount,
    redactedTypes: Array.from(types),
  };
}
