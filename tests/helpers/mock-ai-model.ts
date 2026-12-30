import type { LanguageModel } from "../../apps/api/src/modules/ai/ai-model.provider.js";

export interface StubGenerateOptions {
  prompt?: unknown;
  tools?: unknown;
}

export interface StubGenerateResult {
  content: Array<
    | { type: "text"; text: string }
    | { type: "tool-call"; toolCallId: string; toolName: string; input: string }
  >;
  finishReason: { unified: "stop" | "tool-calls"; raw: string };
  usage: {
    inputTokens: { total: number; noCache: number; cacheRead: number; cacheWrite: number };
    outputTokens: { total: number; text: number; reasoning: number };
  };
  warnings: unknown[];
}

export function createStubLanguageModel(
  doGenerate: (options: StubGenerateOptions) => Promise<StubGenerateResult>
): LanguageModel {
  const model = {
    specificationVersion: "v4" as const,
    provider: "foodloop-test-stub",
    modelId: "stub-v4",
    supportedUrls: {},
    doGenerate,
    doStream: async () => {
      throw new Error("doStream not implemented in test stub");
    },
  };
  return model as unknown as LanguageModel;
}
