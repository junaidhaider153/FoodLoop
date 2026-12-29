import { Global, Module } from "@nestjs/common";
import { S3StorageProvider } from "./s3-storage.provider.js";
import { STORAGE_PROVIDER } from "./storage-provider.interface.js";

@Global()
@Module({
  providers: [
    {
      provide: STORAGE_PROVIDER,
      useClass: S3StorageProvider,
    },
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
