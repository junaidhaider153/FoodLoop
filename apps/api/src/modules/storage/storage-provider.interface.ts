export const STORAGE_PROVIDER = Symbol("STORAGE_PROVIDER");

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB (TRD NFR-02, TDD §10)
export const MAX_SIGNED_URL_TTL_SECONDS = 300; // <= 5 minutes (ADR-010)

export const ALLOWED_PRIVATE_DOC_MIMES: ReadonlySet<string> = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const ALLOWED_FOOD_MEDIA_MIMES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface UploadedObjectMetadata {
  bucket: string;
  objectKey: string;
  detectedMimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
}

export interface SignedUrlResult {
  url: string;
  expiresAt: string;
}

export interface StorageProvider {
  uploadPrivateDocument(input: {
    organizationId: string;
    buffer: Buffer;
    allowedMimes?: ReadonlySet<string>;
  }): Promise<UploadedObjectMetadata>;

  getSignedDownloadUrl(input: {
    bucket?: string;
    objectKey: string;
    expiresInSeconds?: number;
  }): Promise<SignedUrlResult>;

  deleteObject(input: { bucket?: string; objectKey: string }): Promise<void>;

  checkReadiness(): Promise<boolean>;
}
