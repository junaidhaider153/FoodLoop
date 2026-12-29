import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import { assertProductionSecretsValid } from "./common/config.js";
import { configureApiApp } from "./configure-app.js";

async function bootstrap(): Promise<void> {
  assertProductionSecretsValid();

  const app = await NestFactory.create(AppModule);
  configureApiApp(app);

  const swaggerConfig = new DocumentBuilder()
    .setTitle("FoodLoop API")
    .setDescription("Concurrency-safe food waste rescue & donation coordination API")
    .setVersion("1.5.0")
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("api/docs", app, document, {
    jsonDocumentUrl: "api/docs-json",
  });

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
}

void bootstrap();
