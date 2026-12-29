CREATE TYPE "public"."account_status" AS ENUM('ACTIVE', 'SUSPENDED', 'DEACTIVATED');--> statement-breakpoint
CREATE TYPE "public"."document_status" AS ENUM('SUBMITTED', 'APPROVED', 'REJECTED', 'EXPIRED', 'PURGED');--> statement-breakpoint
CREATE TYPE "public"."document_type" AS ENUM('PFA_LICENSE', 'PCC_CERTIFICATE', 'SECP_OR_SOCIETY_REG', 'BUSINESS_TAX_NTN', 'REPRESENTATIVE_ID', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."donation_status" AS ENUM('DRAFT', 'PUBLISHED', 'WITHDRAWN', 'EXPIRED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."member_status" AS ENUM('ACTIVE', 'INVITED', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."org_member_role" AS ENUM('ORG_ADMIN', 'ORG_MEMBER');--> statement-breakpoint
CREATE TYPE "public"."organization_type" AS ENUM('FOOD_DONOR', 'RECIPIENT_NGO');--> statement-breakpoint
CREATE TYPE "public"."outbox_channel" AS ENUM('IN_APP', 'EMAIL', 'WEB_PUSH', 'WEBHOOK');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'DELIVERED', 'FAILED_RETRY', 'DEAD_LETTER');--> statement-breakpoint
CREATE TYPE "public"."quantity_unit" AS ENUM('kg', 'litre', 'portion', 'pack', 'box', 'tray');--> statement-breakpoint
CREATE TYPE "public"."reservation_status" AS ENUM('REQUESTED', 'ACCEPTED', 'READY_FOR_PICKUP', 'COMPLETED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'DISPUTED');--> statement-breakpoint
CREATE TYPE "public"."storage_condition" AS ENUM('AMBIENT', 'CHILLED_0_TO_5C', 'FROZEN_BELOW_MINUS_18C', 'HOT_HELD_ABOVE_60C');--> statement-breakpoint
CREATE TYPE "public"."system_role" AS ENUM('USER', 'ADMIN', 'SUPER_ADMIN');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('PENDING_SUBMISSION', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"organization_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"correlation_id" text NOT NULL,
	"reason" text,
	"before_summary" jsonb,
	"after_summary" jsonb,
	"happened_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "collection_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reservation_id" uuid NOT NULL,
	"actor_id" uuid,
	"event_type" text NOT NULL,
	"from_status" text,
	"to_status" text,
	"observed_quantity" numeric(12, 3),
	"notes" text,
	"evidence_object_key" text,
	"happened_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collection_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reservation_id" uuid NOT NULL,
	"qr_token_hash" text NOT NULL,
	"fallback_pin_hash" text NOT NULL,
	"collector_name" text,
	"failed_pin_attempts" integer DEFAULT 0 NOT NULL,
	"issued_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_tokens_qr_token_hash_unique" UNIQUE("qr_token_hash")
);
--> statement-breakpoint
CREATE TABLE "donation_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"donation_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"alt_text" text,
	"detected_mime_type" text NOT NULL,
	"exif_stripped" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "donations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"donor_organization_id" uuid NOT NULL,
	"pickup_location_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"category_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"total_quantity" numeric(12, 3) NOT NULL,
	"committed_quantity" numeric(12, 3) DEFAULT '0' NOT NULL,
	"collected_quantity" numeric(12, 3) DEFAULT '0' NOT NULL,
	"quantity_unit" "quantity_unit" NOT NULL,
	"storage_condition" "storage_condition" NOT NULL,
	"packaging_condition" text NOT NULL,
	"ingredients_summary" text,
	"allergens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"prepared_at" timestamp with time zone NOT NULL,
	"food_expiry_at" timestamp with time zone NOT NULL,
	"collection_deadline" timestamp with time zone NOT NULL,
	"auto_accept_verified_ngos" boolean DEFAULT false NOT NULL,
	"donor_safety_attested_at" timestamp with time zone,
	"status" "donation_status" DEFAULT 'DRAFT' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "donations_total_qty_positive" CHECK ("donations"."total_quantity" > 0),
	CONSTRAINT "donations_committed_non_negative" CHECK ("donations"."committed_quantity" >= 0),
	CONSTRAINT "donations_collected_non_negative" CHECK ("donations"."collected_quantity" >= 0),
	CONSTRAINT "donations_collected_lte_committed" CHECK ("donations"."collected_quantity" <= "donations"."committed_quantity"),
	CONSTRAINT "donations_committed_lte_total" CHECK ("donations"."committed_quantity" <= "donations"."total_quantity"),
	CONSTRAINT "donations_deadline_lte_expiry" CHECK ("donations"."collection_deadline" <= "donations"."food_expiry_at"),
	CONSTRAINT "donations_prepared_lt_expiry" CHECK ("donations"."prepared_at" < "donations"."food_expiry_at")
);
--> statement-breakpoint
CREATE TABLE "food_categories" (
	"id" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"requires_15pct_shelf_life_check" boolean DEFAULT false NOT NULL,
	"eligibility_notes" text
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_key" text NOT NULL,
	"channel" "outbox_channel" NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "outbox_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"last_error" text,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_outbox_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"label" text DEFAULT 'Primary Branch' NOT NULL,
	"city" text NOT NULL,
	"area_public_label" text NOT NULL,
	"exact_address" text NOT NULL,
	"pickup_instructions" text,
	"location" geometry(point) NOT NULL,
	"public_location" geometry(point) NOT NULL,
	"is_primary" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"org_role" "org_member_role" DEFAULT 'ORG_MEMBER' NOT NULL,
	"member_status" "member_status" DEFAULT 'ACTIVE' NOT NULL,
	"invited_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "organization_type" NOT NULL,
	"legal_name" text NOT NULL,
	"display_name" text NOT NULL,
	"region_pack_id" text DEFAULT 'pk-punjab' NOT NULL,
	"pfa_license_number" text,
	"pcc_registration_number" text,
	"secondary_registration_no" text,
	"contact_phone" text NOT NULL,
	"contact_email" text NOT NULL,
	"verification_status" "verification_status" DEFAULT 'PENDING_SUBMISSION' NOT NULL,
	"nacta_checked_at" timestamp with time zone,
	"nacta_checked_by" uuid,
	"verified_at" timestamp with time zone,
	"verified_by" uuid,
	"verification_expires_at" timestamp with time zone,
	"auto_accept_verified_ngos" boolean DEFAULT false NOT NULL,
	"suspension_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh_key" text NOT NULL,
	"auth_key" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"donation_id" uuid NOT NULL,
	"recipient_organization_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_quantity" numeric(12, 3) NOT NULL,
	"collected_quantity" numeric(12, 3) DEFAULT '0' NOT NULL,
	"quantity_unit" "quantity_unit" NOT NULL,
	"status" "reservation_status" DEFAULT 'REQUESTED' NOT NULL,
	"allocation_released" boolean DEFAULT false NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"donor_reported_quantity" numeric(12, 3),
	"donor_confirmed_handover_at" timestamp with time zone,
	"recipient_confirmed_receipt_at" timestamp with time zone,
	"collector_name" text,
	"collector_phone" text,
	"decision_by" uuid,
	"decision_at" timestamp with time zone,
	"decision_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservations_requested_positive" CHECK ("reservations"."requested_quantity" > 0),
	CONSTRAINT "reservations_collected_non_negative" CHECK ("reservations"."collected_quantity" >= 0),
	CONSTRAINT "reservations_collected_lte_requested" CHECK ("reservations"."collected_quantity" <= "reservations"."requested_quantity")
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_subject_id" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text,
	"full_name" text NOT NULL,
	"phone" text,
	"preferred_locale" text DEFAULT 'en' NOT NULL,
	"system_role" "system_role" DEFAULT 'USER' NOT NULL,
	"account_status" "account_status" DEFAULT 'ACTIVE' NOT NULL,
	"email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_auth_subject_id_unique" UNIQUE("auth_subject_id"),
	CONSTRAINT "user_profiles_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"doc_type" "document_type" NOT NULL,
	"private_object_key" text NOT NULL,
	"detected_mime_type" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"sha256_checksum" text NOT NULL,
	"issue_date" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"status" "document_status" DEFAULT 'SUBMITTED' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"rejection_reason" text,
	"purge_after_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_user_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_events" ADD CONSTRAINT "collection_events_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_events" ADD CONSTRAINT "collection_events_actor_id_user_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_tokens" ADD CONSTRAINT "collection_tokens_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_tokens" ADD CONSTRAINT "collection_tokens_issued_by_user_profiles_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donation_images" ADD CONSTRAINT "donation_images_donation_id_donations_id_fk" FOREIGN KEY ("donation_id") REFERENCES "public"."donations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_donor_organization_id_organizations_id_fk" FOREIGN KEY ("donor_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_pickup_location_id_organization_locations_id_fk" FOREIGN KEY ("pickup_location_id") REFERENCES "public"."organization_locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_category_id_food_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."food_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_id_user_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_recipient_user_id_user_profiles_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_locations" ADD CONSTRAINT "organization_locations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_invited_by_user_profiles_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_nacta_checked_by_user_profiles_id_fk" FOREIGN KEY ("nacta_checked_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_verified_by_user_profiles_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_donation_id_donations_id_fk" FOREIGN KEY ("donation_id") REFERENCES "public"."donations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_recipient_organization_id_organizations_id_fk" FOREIGN KEY ("recipient_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_requested_by_user_profiles_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_decision_by_user_profiles_id_fk" FOREIGN KEY ("decision_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_uploaded_by_user_profiles_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_reviewed_by_user_profiles_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_entity_time_idx" ON "audit_logs" USING btree ("entity_type","entity_id","happened_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_time_idx" ON "audit_logs" USING btree ("actor_id","happened_at");--> statement-breakpoint
CREATE INDEX "auth_tokens_user_purpose_idx" ON "auth_tokens" USING btree ("user_id","purpose");--> statement-breakpoint
CREATE INDEX "collection_events_res_time_idx" ON "collection_events" USING btree ("reservation_id","happened_at");--> statement-breakpoint
CREATE INDEX "collection_tokens_reservation_idx" ON "collection_tokens" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "donation_images_donation_idx" ON "donation_images" USING btree ("donation_id");--> statement-breakpoint
CREATE INDEX "donations_status_deadline_idx" ON "donations" USING btree ("status","collection_deadline");--> statement-breakpoint
CREATE INDEX "donations_donor_created_idx" ON "donations" USING btree ("donor_organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_key_actor_endpoint_uidx" ON "idempotency_keys" USING btree ("key","actor_id","endpoint");--> statement-breakpoint
CREATE INDEX "idempotency_expires_idx" ON "idempotency_keys" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "outbox_status_next_attempt_idx" ON "notification_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "org_locations_org_idx" ON "organization_locations" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "org_members_org_user_uidx" ON "organization_members" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "org_members_user_status_idx" ON "organization_members" USING btree ("user_id","member_status");--> statement-breakpoint
CREATE INDEX "organizations_type_status_idx" ON "organizations" USING btree ("type","verification_status");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reservations_donation_status_idx" ON "reservations" USING btree ("donation_id","status");--> statement-breakpoint
CREATE INDEX "reservations_recipient_created_idx" ON "reservations" USING btree ("recipient_organization_id","created_at");--> statement-breakpoint
CREATE INDEX "reservations_hold_expires_idx" ON "reservations" USING btree ("hold_expires_at");--> statement-breakpoint
CREATE INDEX "verification_docs_org_status_idx" ON "verification_documents" USING btree ("organization_id","status");