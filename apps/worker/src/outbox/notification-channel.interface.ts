export interface OutboxJob {
  id: string;
  eventKey: string;
  channel: "IN_APP" | "EMAIL" | "WEB_PUSH" | "WEBHOOK";
  recipientUserId: string;
  payload: Record<string, unknown>;
  attempts: number;
}

export interface NotificationChannel {
  readonly channel: "EMAIL" | "WEB_PUSH" | "WEBHOOK";
  deliver(job: OutboxJob): Promise<void>;
}
