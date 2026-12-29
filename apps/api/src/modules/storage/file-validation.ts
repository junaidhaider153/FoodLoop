import { createHash } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import { AppException } from "../../common/app-exception.js";
import {
  ALLOWED_PRIVATE_DOC_MIMES,
  MAX_UPLOAD_BYTES,
} from "./storage-provider.interface.js";

export interface ValidatedUpload {
  detectedMimeType: string;
  extension: string;
  fileSizeBytes: number;
  sha256Checksum: string;
}

/**
 * Validates file size (<= 5 MB) and detects real MIME strictly via magic bytes (ADR-021, TRD NFR-02).
 * Client-supplied Content-Type headers and filenames are never trusted.
 */
export async function validateUploadedBuffer(
  buffer: Buffer,
  allowedMimes: ReadonlySet<string> = ALLOWED_PRIVATE_DOC_MIMES
): Promise<ValidatedUpload> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppException(400, "VALIDATION_ERROR", "Uploaded file is empty.");
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new AppException(
      400,
      "VALIDATION_ERROR",
      `File exceeds the maximum allowed size of ${MAX_UPLOAD_BYTES} bytes (5 MB).`
    );
  }

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || !allowedMimes.has(detected.mime)) {
    throw new AppException(
      400,
      "VALIDATION_ERROR",
      "Unsupported or spoofed file type. Allowed types: PDF, JPEG, PNG, WEBP."
    );
  }

  const sha256Checksum = createHash("sha256").update(buffer).digest("hex");
  return {
    detectedMimeType: detected.mime,
    extension: detected.ext,
    fileSizeBytes: buffer.length,
    sha256Checksum,
  };
}
