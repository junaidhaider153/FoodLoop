/**
 * Runtime configuration and production secret hygiene checks (TRD NFR-02).
 */
export function assertProductionSecretsValid(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== "production") {
    return;
  }

  const requiredSecrets = [
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "COLLECTION_TOKEN_HMAC_SECRET",
  ] as const;

  for (const name of requiredSecrets) {
    const value = env[name];
    if (!value || value.startsWith("replace-with") || value.length < 32) {
      throw new Error(
        `[config] ${name} must be set to a strong secret (>=32 chars, not starting with "replace-with") in production.`
      );
    }
  }
}

export function getJwtAccessSecret(env: NodeJS.ProcessEnv = process.env): string {
  assertProductionSecretsValid(env);
  return env.JWT_ACCESS_SECRET ?? "dev-only-access-secret-not-for-production-0000000000000000";
}

export function getWebOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return (env.WEB_ORIGIN ?? "http://localhost:3000").replace(/\/$/, "");
}

export function getCollectionTokenHmacSecret(env: NodeJS.ProcessEnv = process.env): string {
  assertProductionSecretsValid(env);
  return (
    env.COLLECTION_TOKEN_HMAC_SECRET ??
    "dev-only-hmac-secret-not-for-production-0000000000000000"
  );
}
