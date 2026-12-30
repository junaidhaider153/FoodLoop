ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "ai_assistant_opt_in" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "whatsapp_webhook_url" text;
--> statement-breakpoint
ALTER TABLE "donations" ADD COLUMN IF NOT EXISTS "expiry_risk_nudge_sent_at" timestamp with time zone;
