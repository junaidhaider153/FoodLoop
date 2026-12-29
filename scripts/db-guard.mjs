/**
 * Local-host guard for test databases and seed scripts (T0.1).
 * Prevents automated tests or dev seeds from ever touching staging or production databases.
 */
const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function assertLocalDatabaseUrl(urlString, label = "DATABASE_URL") {
  if (!urlString || typeof urlString !== "string") {
    throw new Error(`[db-guard] ${label} must be set to a local PostgreSQL connection string.`);
  }

  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error(`[db-guard] ${label} is not a valid URL.`);
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(`[db-guard] ${label} must use postgres:// or postgresql:// protocol.`);
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOCAL_HOSTS.has(host)) {
    throw new Error(
      `[db-guard] Refusing to operate on non-local host "${host}" for ${label}. Only localhost, 127.0.0.1, or ::1 are permitted.`
    );
  }

  return parsed;
}
