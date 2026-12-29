import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { S3StorageProvider } from "../../apps/api/src/modules/storage/s3-storage.provider.js";
import { MAX_UPLOAD_BYTES } from "../../apps/api/src/modules/storage/storage-provider.interface.js";
import { AppException } from "../../apps/api/src/common/app-exception.js";
import { LocalS3TestServer } from "../helpers/local-s3-server.js";

// Valid minimal PDF header bytes (magic bytes recognized by file-type)
const SAMPLE_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "utf8");

// Valid 1x1 PNG bytes
const SAMPLE_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

describe("Ticket T1.2 — S3 StorageProvider (Magic Bytes, 5 MB Cap, Private Bucket, Signed URL Expiry)", () => {
  let s3Server: LocalS3TestServer;
  let storage: S3StorageProvider;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    s3Server = new LocalS3TestServer({
      accessKey: "foodloop_s3",
      secretKey: "foodloop_s3_dev_secret",
      buckets: ["foodloop-private-docs", "foodloop-media"],
    });
    const endpoint = await s3Server.start();

    process.env.S3_ENDPOINT = endpoint;
    process.env.S3_REGION = "us-east-1";
    process.env.S3_ACCESS_KEY = "foodloop_s3";
    process.env.S3_SECRET_KEY = "foodloop_s3_dev_secret";
    process.env.S3_FORCE_PATH_STYLE = "true";
    process.env.S3_BUCKET_PRIVATE_DOCS = "foodloop-private-docs";

    storage = new S3StorageProvider();
  });

  afterAll(async () => {
    await s3Server.stop();
    process.env = originalEnv;
  });

  it("uploads valid PDF and PNG documents, records magic-byte MIME + SHA-256, and verifies readiness", async () => {
    expect(await storage.checkReadiness()).toBe(true);

    const orgId = randomUUID();
    const pdfMeta = await storage.uploadPrivateDocument({
      organizationId: orgId,
      buffer: SAMPLE_PDF,
    });
    expect(pdfMeta.detectedMimeType).toBe("application/pdf");
    expect(pdfMeta.fileSizeBytes).toBe(SAMPLE_PDF.length);
    expect(pdfMeta.sha256Checksum).toBe(createHash("sha256").update(SAMPLE_PDF).digest("hex"));
    expect(pdfMeta.objectKey).toMatch(new RegExp(`^verification/${orgId}/[0-9a-f-]+\\.pdf$`));

    const pngMeta = await storage.uploadPrivateDocument({
      organizationId: orgId,
      buffer: SAMPLE_PNG,
    });
    expect(pngMeta.detectedMimeType).toBe("image/png");
    expect(pngMeta.fileSizeBytes).toBe(SAMPLE_PNG.length);
  });

  it("rejects spoofed MIME payloads, empty files, and files exceeding 5 MB", async () => {
    const orgId = randomUUID();

    // HTML/JS payload pretending to be a PDF or image
    const spoofedHtml = Buffer.from("<html><script>alert('xss')</script></html>", "utf8");
    await expect(
      storage.uploadPrivateDocument({ organizationId: orgId, buffer: spoofedHtml })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    // Empty file
    await expect(
      storage.uploadPrivateDocument({ organizationId: orgId, buffer: Buffer.alloc(0) })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    // 5 MB + 1 byte PDF
    const oversized = Buffer.concat([SAMPLE_PDF, Buffer.alloc(MAX_UPLOAD_BYTES - SAMPLE_PDF.length + 1, 0x20)]);
    await expect(
      storage.uploadPrivateDocument({ organizationId: orgId, buffer: oversized })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("denies anonymous GET with 403, serves valid <=300s signed URL, and rejects expired or >300s URLs", async () => {
    const orgId = randomUUID();
    const uploaded = await storage.uploadPrivateDocument({
      organizationId: orgId,
      buffer: SAMPLE_PNG,
    });

    // Reject >300s signed URL generation (ADR-010)
    await expect(
      storage.getSignedDownloadUrl({ objectKey: uploaded.objectKey, expiresInSeconds: 301 })
    ).rejects.toBeInstanceOf(AppException);

    // Anonymous GET directly to bucket/key returns 403 AccessDenied
    const directUrl = `${s3Server.endpoint}/${uploaded.bucket}/${uploaded.objectKey}`;
    const anonRes = await fetch(directUrl);
    expect(anonRes.status).toBe(403);

    // Signed URL with 1s TTL downloads exact bytes immediately
    const signed = await storage.getSignedDownloadUrl({
      objectKey: uploaded.objectKey,
      expiresInSeconds: 1,
    });
    const okRes = await fetch(signed.url);
    expect(okRes.status).toBe(200);
    const body = Buffer.from(await okRes.arrayBuffer());
    expect(body.equals(SAMPLE_PNG)).toBe(true);

    // Wait 2.1s -> same signed URL must expire and return 403
    await new Promise((r) => setTimeout(r, 2100));
    const expiredRes = await fetch(signed.url);
    expect(expiredRes.status).toBe(403);

    // Deleting object removes it cleanly
    await storage.deleteObject({ objectKey: uploaded.objectKey });
    const afterDeleteSigned = await storage.getSignedDownloadUrl({
      objectKey: uploaded.objectKey,
      expiresInSeconds: 60,
    });
    const missingRes = await fetch(afterDeleteSigned.url);
    expect(missingRes.status).toBe(404);
  });
});
