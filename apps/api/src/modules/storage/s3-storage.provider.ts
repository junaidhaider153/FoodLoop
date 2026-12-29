import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AppException } from "../../common/app-exception.js";
import { validateUploadedBuffer } from "./file-validation.js";
import {
  ALLOWED_PRIVATE_DOC_MIMES,
  MAX_SIGNED_URL_TTL_SECONDS,
  type SignedUrlResult,
  type StorageProvider,
  type UploadedObjectMetadata,
} from "./storage-provider.interface.js";

/**
 * Pure S3-compatible StorageProvider (ADR-008, ADR-019, ADR-021).
 * Works identically against SeaweedFS (local/CI), Cloudflare R2, and AWS S3.
 */
@Injectable()
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly privateDocsBucket: string;

  constructor() {
    const endpoint = process.env.S3_ENDPOINT ?? "http://127.0.0.1:8333";
    const region = process.env.S3_REGION ?? "us-east-1";
    const accessKeyId = process.env.S3_ACCESS_KEY ?? "foodloop_s3";
    const secretAccessKey = process.env.S3_SECRET_KEY ?? "foodloop_s3_dev_secret";
    const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE ?? "true") !== "false";

    this.privateDocsBucket = process.env.S3_BUCKET_PRIVATE_DOCS ?? "foodloop-private-docs";

    this.client = new S3Client({
      endpoint,
      region,
      forcePathStyle,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  async uploadPrivateDocument(input: {
    organizationId: string;
    buffer: Buffer;
    allowedMimes?: ReadonlySet<string>;
  }): Promise<UploadedObjectMetadata> {
    const validated = await validateUploadedBuffer(
      input.buffer,
      input.allowedMimes ?? ALLOWED_PRIVATE_DOC_MIMES
    );

    const objectKey = `verification/${input.organizationId}/${randomUUID()}.${validated.extension}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.privateDocsBucket,
        Key: objectKey,
        Body: input.buffer,
        ContentType: validated.detectedMimeType,
        ContentLength: validated.fileSizeBytes,
        Metadata: {
          sha256: validated.sha256Checksum,
        },
      })
    );

    return {
      bucket: this.privateDocsBucket,
      objectKey,
      detectedMimeType: validated.detectedMimeType,
      fileSizeBytes: validated.fileSizeBytes,
      sha256Checksum: validated.sha256Checksum,
    };
  }

  async getSignedDownloadUrl(input: {
    bucket?: string;
    objectKey: string;
    expiresInSeconds?: number;
  }): Promise<SignedUrlResult> {
    const ttl = input.expiresInSeconds ?? MAX_SIGNED_URL_TTL_SECONDS;
    if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_SIGNED_URL_TTL_SECONDS) {
      throw new AppException(
        400,
        "VALIDATION_ERROR",
        `Signed download URL TTL must be an integer between 1 and ${MAX_SIGNED_URL_TTL_SECONDS} seconds.`
      );
    }

    const bucket = input.bucket ?? this.privateDocsBucket;
    const url = await getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: bucket,
        Key: input.objectKey,
      }),
      { expiresIn: ttl }
    );

    return {
      url,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async deleteObject(input: { bucket?: string; objectKey: string }): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: input.bucket ?? this.privateDocsBucket,
        Key: input.objectKey,
      })
    );
  }

  async checkReadiness(): Promise<boolean> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.privateDocsBucket }));
      return true;
    } catch {
      return false;
    }
  }
}
