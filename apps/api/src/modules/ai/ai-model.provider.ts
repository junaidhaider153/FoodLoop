import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { AiConfigService } from "./ai-config.service.js";

export type { LanguageModel };

export const AI_MODEL_RESOLVER = Symbol("AI_MODEL_RESOLVER");

export interface AiModelResolver {
  getLanguageModel(): LanguageModel | null;
}

export class DefaultAiModelResolver implements AiModelResolver {
  constructor(private readonly aiConfig: AiConfigService) {}

  getLanguageModel(): LanguageModel | null {
    const cfg = this.aiConfig.getProviderConfig();
    if (!cfg) return null;

    const provider = createOpenAICompatible({
      name: "foodloop-ai",
      baseURL: cfg.baseURL,
      apiKey: cfg.apiKey,
    });

    return provider.chatModel(cfg.model);
  }
}
