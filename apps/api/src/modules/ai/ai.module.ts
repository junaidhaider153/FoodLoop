import { Module } from "@nestjs/common";
import { AiConfigService } from "./ai-config.service.js";
import { AiController } from "./ai.controller.js";
import { AiMcpToolsService } from "./ai-mcp-tools.service.js";
import { AI_MODEL_RESOLVER, DefaultAiModelResolver } from "./ai-model.provider.js";
import { DraftExtractorService } from "./draft-extractor.service.js";
import { ExpiryTriageService } from "./expiry-triage.service.js";

@Module({
  controllers: [AiController],
  providers: [
    AiConfigService,
    AiMcpToolsService,
    DraftExtractorService,
    ExpiryTriageService,
    {
      provide: AI_MODEL_RESOLVER,
      inject: [AiConfigService],
      useFactory: (aiConfig: AiConfigService) => new DefaultAiModelResolver(aiConfig),
    },
  ],
  exports: [
    AiConfigService,
    AiMcpToolsService,
    DraftExtractorService,
    ExpiryTriageService,
    AI_MODEL_RESOLVER,
  ],
})
export class AiModule {}
