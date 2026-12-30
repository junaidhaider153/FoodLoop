import { Module } from "@nestjs/common";
import { AiConfigService } from "./ai-config.service.js";
import { AiController } from "./ai.controller.js";
import { AiMcpToolsService } from "./ai-mcp-tools.service.js";
import { AI_MODEL_RESOLVER, DefaultAiModelResolver } from "./ai-model.provider.js";

@Module({
  controllers: [AiController],
  providers: [
    AiConfigService,
    AiMcpToolsService,
    {
      provide: AI_MODEL_RESOLVER,
      inject: [AiConfigService],
      useFactory: (aiConfig: AiConfigService) => new DefaultAiModelResolver(aiConfig),
    },
  ],
  exports: [AiConfigService, AiMcpToolsService, AI_MODEL_RESOLVER],
})
export class AiModule {}
