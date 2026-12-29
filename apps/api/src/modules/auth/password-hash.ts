import {
  argon2 as cryptoArgon2,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const ARGON2_MEMORY_KIB = 65536; // 64 MiB
const ARGON2_PASSES = 3;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LENGTH = 32;
const ARGON2_SALT_LENGTH = 16;

function deriveArgon2id(
  password: string,
  salt: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    cryptoArgon2(
      "argon2id",
      {
        message: password,
        nonce: salt,
        memory,
        passes,
        parallelism,
        tagLength,
      },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      }
    );
  });
}

/**
 * Hashes a password using Node 24's built-in OpenSSL Argon2id in standard PHC string format.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(ARGON2_SALT_LENGTH);
  const derived = await deriveArgon2id(
    password,
    salt,
    ARGON2_MEMORY_KIB,
    ARGON2_PASSES,
    ARGON2_PARALLELISM,
    ARGON2_TAG_LENGTH
  );
  const saltB64 = salt.toString("base64").replace(/=+$/, "");
  const hashB64 = derived.toString("base64").replace(/=+$/, "");
  return `$argon2id$v=19$m=${ARGON2_MEMORY_KIB},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}$${saltB64}$${hashB64}`;
}

/**
 * Verifies a password against a PHC Argon2id hash using constant-time comparison.
 */
export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const parts = encodedHash.split("$");
  // Expected: ["", "argon2id", "v=19", "m=...,t=...,p=...", "<salt>", "<hash>"]
  if (parts.length !== 6 || parts[1] !== "argon2id") {
    return false;
  }

  const paramsPart = parts[3] ?? "";
  const saltPart = parts[4] ?? "";
  const hashPart = parts[5] ?? "";
  const paramMap = new Map<string, number>();
  for (const segment of paramsPart.split(",")) {
    const [k, v] = segment.split("=");
    if (k && v) {
      paramMap.set(k, Number(v));
    }
  }

  const memory = paramMap.get("m");
  const passes = paramMap.get("t");
  const parallelism = paramMap.get("p");
  if (!memory || !passes || !parallelism) {
    return false;
  }

  try {
    const salt = Buffer.from(saltPart, "base64");
    const expected = Buffer.from(hashPart, "base64");
    if (salt.length === 0 || expected.length === 0) {
      return false;
    }
    const actual = await deriveArgon2id(
      password,
      salt,
      memory,
      passes,
      parallelism,
      expected.length
    );
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}
