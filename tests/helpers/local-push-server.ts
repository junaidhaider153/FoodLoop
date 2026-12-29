import { createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import https from "node:https";

export interface CapturedPushRequest {
  path: string;
  authorization: string | undefined;
  contentEncoding: string | undefined;
  ttl: string | undefined;
  bodyLength: number;
}

function derLen(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  if (len < 0x100) return Buffer.from([0x81, len]);
  return Buffer.from([0x82, (len >> 8) & 0xff, len & 0xff]);
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

function derSeq(...items: Buffer[]): Buffer {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(...items: Buffer[]): Buffer {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(buf: Buffer): Buffer {
  const prefixed = (buf[0]! & 0x80) !== 0 ? Buffer.concat([Buffer.from([0x00]), buf]) : buf;
  return derTag(0x02, prefixed);
}

function derBitString(buf: Buffer): Buffer {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derOctetString(buf: Buffer): Buffer {
  return derTag(0x04, buf);
}

function derOid(bytes: number[]): Buffer {
  return derTag(0x06, Buffer.from(bytes));
}

function derUtf8(str: string): Buffer {
  return derTag(0x0c, Buffer.from(str, "utf8"));
}

function derUtcTime(date: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yy = pad(date.getUTCFullYear() % 100);
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return derTag(0x17, Buffer.from(`${yy}${mm}${dd}${hh}${mi}${ss}Z`, "ascii"));
}

/**
 * Generates an ephemeral self-signed ECDSA P-256 X.509 v3 certificate for 127.0.0.1 / localhost
 * using only Node built-in `node:crypto` (no external OpenSSL binary or npm deps).
 */
function generateSelfSignedLocalhostCert(): { keyPem: string; certPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spkiDer = publicKey.export({ type: "spki", format: "der" });

  // OID 1.2.840.10045.4.3.2 (ecdsa-with-SHA256)
  const sigAlg = derSeq(derOid([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]));
  // OID 2.5.4.3 (commonName)
  const name = derSeq(derSet(derSeq(derOid([0x55, 0x04, 0x03]), derUtf8("127.0.0.1"))));

  const now = new Date();
  const notBefore = new Date(now.getTime() - 60_000);
  const notAfter = new Date(now.getTime() + 24 * 60 * 60_000);

  // SubjectAltName extension (OID 2.5.29.17): DNS:localhost + IP:127.0.0.1
  const sanValue = derSeq(
    derTag(0x82, Buffer.from("localhost", "ascii")),
    derTag(0x87, Buffer.from([127, 0, 0, 1]))
  );
  const sanExt = derSeq(derOid([0x55, 0x1d, 0x11]), derOctetString(sanValue));
  // BasicConstraints extension (OID 2.5.29.19): CA=TRUE so Node trusts it as a root CA in Agent({ ca })
  const bcExt = derSeq(
    derOid([0x55, 0x1d, 0x13]),
    derTag(0x01, Buffer.from([0xff])), // critical = true
    derOctetString(derSeq(derTag(0x01, Buffer.from([0xff])))) // cA = true
  );
  const extensions = derTag(0xa3, derSeq(bcExt, sanExt));

  const serial = randomBytes(8);
  serial[0] = (serial[0]! & 0x7f) | 0x01;

  const tbs = derSeq(
    derTag(0xa0, derInt(Buffer.from([0x02]))), // v3
    derInt(serial),
    sigAlg,
    name,
    derSeq(derUtcTime(notBefore), derUtcTime(notAfter)),
    name,
    spkiDer,
    extensions
  );

  const signer = createSign("SHA256");
  signer.update(tbs);
  const signature = signer.sign(privateKey);

  const certDer = derSeq(tbs, sigAlg, derBitString(signature));
  const b64 = certDer.toString("base64").match(/.{1,64}/g)!.join("\n");
  const certPem = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
  const keyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

  return { keyPem, certPem };
}

/**
 * Lightweight local HTTPS Web Push endpoint stub for integration testing real VAPID signing
 * and AES-128-GCM encryption via `web-push` over strict TLS without external internet calls.
 */
export class LocalPushTestServer {
  private server: https.Server | null = null;
  readonly received: CapturedPushRequest[] = [];
  nextStatus = 201;
  baseUrl = "";
  agent!: https.Agent;

  async start(): Promise<string> {
    const { keyPem, certPem } = generateSelfSignedLocalhostCert();
    this.agent = new https.Agent({ ca: certPem });

    this.server = https.createServer({ key: keyPem, cert: certPem }, (req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        this.received.push({
          path: req.url ?? "/",
          authorization: req.headers.authorization,
          contentEncoding: req.headers["content-encoding"],
          ttl: typeof req.headers.ttl === "string" ? req.headers.ttl : undefined,
          bodyLength: body.length,
        });
        res.statusCode = this.nextStatus;
        res.end();
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(0, "127.0.0.1", () => resolve());
    });

    const addr = this.server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Failed to bind LocalPushTestServer");
    }
    this.baseUrl = `https://127.0.0.1:${addr.port}`;
    return this.baseUrl;
  }

  clear(): void {
    this.received.length = 0;
  }

  async stop(): Promise<void> {
    this.agent?.destroy();
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}
