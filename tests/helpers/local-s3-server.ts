import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function rfc3986Encode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function parseAmzDate(amzDate: string): number | null {
  const m = amzDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

/**
 * Lightweight local S3-compatible path-style HTTP server for automated tests without Docker.
 * Enforces AWS SigV4 authentication, rejects anonymous requests with 403 AccessDenied,
 * verifies presigned URL HMAC-SHA256 signatures and X-Amz-Expires timestamps, and persists
 * objects inside an isolated temporary directory removed on stop().
 */
export class LocalS3TestServer {
  private server: http.Server | null = null;
  private tempDir = "";
  private readonly buckets: Set<string>;
  private readonly accessKey: string;
  private readonly secretKey: string;
  private readonly contentTypes = new Map<string, string>();
  endpoint = "";

  constructor(opts?: {
    accessKey?: string;
    secretKey?: string;
    buckets?: string[];
  }) {
    this.accessKey = opts?.accessKey ?? "foodloop_s3";
    this.secretKey = opts?.secretKey ?? "foodloop_s3_dev_secret";
    this.buckets = new Set(opts?.buckets ?? ["foodloop-private-docs", "foodloop-media"]);
  }

  private verifyPresignedGet(req: http.IncomingMessage, url: URL): { ok: boolean; reason?: string } {
    const algorithm = url.searchParams.get("X-Amz-Algorithm");
    const credential = url.searchParams.get("X-Amz-Credential");
    const amzDate = url.searchParams.get("X-Amz-Date");
    const expiresStr = url.searchParams.get("X-Amz-Expires");
    const signedHeaders = url.searchParams.get("X-Amz-SignedHeaders");
    const signature = url.searchParams.get("X-Amz-Signature");

    if (
      algorithm !== "AWS4-HMAC-SHA256" ||
      !credential ||
      !amzDate ||
      !expiresStr ||
      !signedHeaders ||
      !signature
    ) {
      return { ok: false, reason: "Missing SigV4 query parameters" };
    }

    const credParts = credential.split("/");
    if (credParts.length !== 5 || credParts[0] !== this.accessKey || credParts[3] !== "s3" || credParts[4] !== "aws4_request") {
      return { ok: false, reason: "Invalid credential scope" };
    }
    const dateStamp = credParts[1]!;
    const region = credParts[2]!;

    const signedAtSec = parseAmzDate(amzDate);
    const expiresSec = Number(expiresStr);
    if (signedAtSec === null || !Number.isFinite(expiresSec) || expiresSec < 1) {
      return { ok: false, reason: "Invalid signing date or expiry" };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > signedAtSec + expiresSec) {
      return { ok: false, reason: "Request has expired" };
    }

    const canonicalUri = url.pathname
      .split("/")
      .map((seg) => rfc3986Encode(decodeURIComponent(seg)))
      .join("/");

    const queryPairs: Array<[string, string]> = [];
    for (const [k, v] of url.searchParams.entries()) {
      if (k === "X-Amz-Signature") continue;
      queryPairs.push([rfc3986Encode(k), rfc3986Encode(v)]);
    }
    queryPairs.sort((a, b) =>
      a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1
    );
    const canonicalQuery = queryPairs.map(([k, v]) => `${k}=${v}`).join("&");

    const headerNames = signedHeaders
      .split(";")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
      .sort();
    const canonicalHeaders = headerNames
      .map((h) => {
        const val = req.headers[h];
        const str = Array.isArray(val) ? val.join(",") : (val ?? "");
        return `${h}:${str.trim().replace(/\s+/g, " ")}\n`;
      })
      .join("");

    const canonicalRequest = [
      req.method ?? "GET",
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      headerNames.join(";"),
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const scope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmac(`AWS4${this.secretKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, "s3");
    const kSigning = hmac(kService, "aws4_request");
    const expectedSig = hmac(kSigning, stringToSign).toString("hex");

    const a = Buffer.from(signature, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, reason: "SignatureDoesNotMatch" };
    }

    return { ok: true };
  }

  private verifyHeaderAuth(req: http.IncomingMessage): boolean {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith("AWS4-HMAC-SHA256 ")) return false;
    return auth.includes(`Credential=${this.accessKey}/`);
  }

  private resolveObjectFile(bucket: string, key: string): string {
    const safeKeyHash = sha256Hex(`${bucket}:${key}`);
    return path.join(this.tempDir, bucket, safeKeyHash);
  }

  async start(): Promise<string> {
    this.tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "foodloop-s3-"));
    for (const b of this.buckets) {
      fs.mkdirSync(path.join(this.tempDir, b), { recursive: true });
    }

    this.server = http.createServer((req, res) => {
      const host = req.headers.host ?? "127.0.0.1";
      const url = new URL(req.url ?? "/", `http://${host}`);
      const segments = url.pathname.replace(/^\/+/, "").split("/");
      const bucket = segments[0] ? decodeURIComponent(segments[0]) : "";
      const key = segments.slice(1).map((s) => decodeURIComponent(s)).join("/");

      // Enforce authentication on every operation (no anonymous access)
      const isPresigned = url.searchParams.has("X-Amz-Signature");
      if (isPresigned) {
        const check = this.verifyPresignedGet(req, url);
        if (!check.ok) {
          res.statusCode = 403;
          res.setHeader("Content-Type", "application/xml");
          res.end(`<Error><Code>AccessDenied</Code><Message>${check.reason}</Message></Error>`);
          return;
        }
      } else if (!this.verifyHeaderAuth(req)) {
        res.statusCode = 403;
        res.setHeader("Content-Type", "application/xml");
        res.end(`<Error><Code>AccessDenied</Code><Message>Anonymous access denied</Message></Error>`);
        return;
      }

      if (!bucket || !this.buckets.has(bucket)) {
        res.statusCode = 404;
        res.end(`<Error><Code>NoSuchBucket</Code></Error>`);
        return;
      }

      if (req.method === "HEAD" && !key) {
        res.statusCode = 200;
        res.end();
        return;
      }

      if (!key) {
        res.statusCode = 400;
        res.end();
        return;
      }

      const filePath = this.resolveObjectFile(bucket, key);
      const mapKey = `${bucket}/${key}`;

      if (req.method === "PUT") {
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
          const body = Buffer.concat(chunks);
          fs.writeFileSync(filePath, body);
          const contentType = req.headers["content-type"] ?? "application/octet-stream";
          this.contentTypes.set(mapKey, contentType);
          res.statusCode = 200;
          res.setHeader("ETag", `"${sha256Hex(body)}"`);
          res.end();
        });
        return;
      }

      if (req.method === "GET") {
        if (!fs.existsSync(filePath)) {
          res.statusCode = 404;
          res.end(`<Error><Code>NoSuchKey</Code></Error>`);
          return;
        }
        const body = fs.readFileSync(filePath);
        res.statusCode = 200;
        res.setHeader("Content-Type", this.contentTypes.get(mapKey) ?? "application/octet-stream");
        res.setHeader("Content-Length", String(body.length));
        res.end(body);
        return;
      }

      if (req.method === "DELETE") {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        this.contentTypes.delete(mapKey);
        res.statusCode = 204;
        res.end();
        return;
      }

      res.statusCode = 405;
      res.end();
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(0, "127.0.0.1", () => resolve());
    });

    const addr = this.server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Failed to bind LocalS3TestServer");
    }
    this.endpoint = `http://127.0.0.1:${addr.port}`;
    return this.endpoint;
  }

  async stop(): Promise<void> {
    if (this.server) {
      const srv = this.server;
      this.server = null;
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    if (this.tempDir && fs.existsSync(this.tempDir)) {
      fs.rmSync(this.tempDir, { recursive: true, force: true });
    }
  }
}
