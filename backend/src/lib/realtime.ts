import { config } from "../config";

const PUBLIC_CHANNEL = "foodloop:public";
const BROADCAST_TIMEOUT_MS = 4_000;

let warnedMissingConfig = false;

async function publishBroadcast(
  topic: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const baseUrl = config.supabaseUrl.trim().replace(/\/+$/, "");
  const serviceRoleKey = config.supabaseServiceRoleKey.trim();

  if (!baseUrl || !serviceRoleKey) {
    if (!warnedMissingConfig) {
      warnedMissingConfig = true;
      console.warn(
        "Supabase Realtime Broadcast skipped: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set."
      );
    }
    return;
  }

  try {
    const res = await fetch(`${baseUrl}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic,
            event,
            payload,
          },
        ],
      }),
      signal: AbortSignal.timeout(BROADCAST_TIMEOUT_MS),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(
        `Supabase Realtime Broadcast failed (${res.status}) for ${topic}/${event}: ${body}`
      );
    }
  } catch (err) {
    console.warn(
      `Supabase Realtime Broadcast error for ${topic}/${event}:`,
      err
    );
  }
}

export async function emitBroadcast(
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  await publishBroadcast(PUBLIC_CHANNEL, event, payload);
}

export async function emitToUser(
  userId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  await publishBroadcast(`foodloop:user:${userId}`, event, payload);
}
