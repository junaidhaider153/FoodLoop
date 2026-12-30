import {
  pgTable,
  pgEnum,
  uuid,
  text,
  numeric,
  integer,
  boolean,
  timestamp,
  jsonb,
  geometry,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// --- Controlled Domain Enums ---

export const systemRoleEnum = pgEnum("system_role", ["USER", "ADMIN", "SUPER_ADMIN"]);
export const accountStatusEnum = pgEnum("account_status", ["ACTIVE", "SUSPENDED", "DEACTIVATED"]);

export const organizationTypeEnum = pgEnum("organization_type", ["FOOD_DONOR", "RECIPIENT_NGO"]);
export const verificationStatusEnum = pgEnum("verification_status", [
  "PENDING_SUBMISSION",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
]);
export const orgMemberRoleEnum = pgEnum("org_member_role", ["ORG_ADMIN", "ORG_MEMBER"]);
export const memberStatusEnum = pgEnum("member_status", ["ACTIVE", "INVITED", "REVOKED"]);

export const documentTypeEnum = pgEnum("document_type", [
  "PFA_LICENSE",
  "PCC_CERTIFICATE",
  "SECP_OR_SOCIETY_REG",
  "BUSINESS_TAX_NTN",
  "REPRESENTATIVE_ID",
  "OTHER",
]);
export const documentStatusEnum = pgEnum("document_status", [
  "SUBMITTED",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
  "PURGED",
]);

export const quantityUnitEnum = pgEnum("quantity_unit", [
  "kg",
  "litre",
  "portion",
  "pack",
  "box",
  "tray",
]);
export const storageConditionEnum = pgEnum("storage_condition", [
  "AMBIENT",
  "CHILLED_0_TO_5C",
  "FROZEN_BELOW_MINUS_18C",
  "HOT_HELD_ABOVE_60C",
]);
export const donationStatusEnum = pgEnum("donation_status", [
  "DRAFT",
  "PUBLISHED",
  "WITHDRAWN",
  "EXPIRED",
  "ARCHIVED",
]);

export const reservationStatusEnum = pgEnum("reservation_status", [
  "REQUESTED",
  "ACCEPTED",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
  "DISPUTED",
]);

export const outboxChannelEnum = pgEnum("outbox_channel", [
  "IN_APP",
  "EMAIL",
  "WEB_PUSH",
  "WEBHOOK",
]);
export const outboxStatusEnum = pgEnum("outbox_status", [
  "PENDING",
  "PROCESSING",
  "DELIVERED",
  "FAILED_RETRY",
  "DEAD_LETTER",
]);

// --- 1. Identity & Organizations ---

export const userProfiles = pgTable("user_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  authSubjectId: text("auth_subject_id").notNull().unique(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"), // Null when AUTH_PROVIDER=supabase
  fullName: text("full_name").notNull(),
  phone: text("phone"),
  preferredLocale: text("preferred_locale").notNull().default("en"),
  systemRole: systemRoleEnum("system_role").notNull().default("USER"),
  accountStatus: accountStatusEnum("account_status").notNull().default("ACTIVE"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: organizationTypeEnum("type").notNull(),
    legalName: text("legal_name").notNull(),
    displayName: text("display_name").notNull(),
    regionPackId: text("region_pack_id").notNull().default("pk-punjab"),
    pfaLicenseNumber: text("pfa_license_number"),
    pccRegistrationNumber: text("pcc_registration_number"), // Punjab Charity Commission (PCC)
    secondaryRegistrationNo: text("secondary_registration_no"), // SECP / Society / NTN
    contactPhone: text("contact_phone").notNull(),
    contactEmail: text("contact_email").notNull(),
    verificationStatus: verificationStatusEnum("verification_status")
      .notNull()
      .default("PENDING_SUBMISSION"),
    nactaCheckedAt: timestamp("nacta_checked_at", { withTimezone: true }),
    nactaCheckedBy: uuid("nacta_checked_by").references(() => userProfiles.id),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: uuid("verified_by").references(() => userProfiles.id),
    verificationExpiresAt: timestamp("verification_expires_at", { withTimezone: true }),
    autoAcceptVerifiedNgos: boolean("auto_accept_verified_ngos").notNull().default(false),
    aiAssistantOptIn: boolean("ai_assistant_opt_in").notNull().default(false),
    whatsappWebhookUrl: text("whatsapp_webhook_url"),
    suspensionReason: text("suspension_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("organizations_type_status_idx").on(t.type, t.verificationStatus),
  ]
);

export const organizationMembers = pgTable(
  "organization_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    orgRole: orgMemberRoleEnum("org_role").notNull().default("ORG_MEMBER"),
    memberStatus: memberStatusEnum("member_status").notNull().default("ACTIVE"),
    invitedBy: uuid("invited_by").references(() => userProfiles.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("org_members_org_user_uidx").on(t.organizationId, t.userId),
    index("org_members_user_status_idx").on(t.userId, t.memberStatus),
  ]
);

export const organizationLocations = pgTable(
  "organization_locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Primary Branch"),
    city: text("city").notNull(),
    areaPublicLabel: text("area_public_label").notNull(), // Safe public neighborhood label
    exactAddress: text("exact_address").notNull(), // Revealed only after ACCEPTED
    pickupInstructions: text("pickup_instructions"),
    // Native Drizzle geometry(Point, 4326); functional GiST index on (location::geography) in SQL migration
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    // Snapped to a ~400 m grid at write time. Discovery, radius and distance use ONLY this column.
    publicLocation: geometry("public_location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    isPrimary: boolean("is_primary").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("org_locations_org_idx").on(t.organizationId)]
);

export const verificationDocuments = pgTable(
  "verification_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => userProfiles.id),
    docType: documentTypeEnum("doc_type").notNull(),
    privateObjectKey: text("private_object_key").notNull(),
    detectedMimeType: text("detected_mime_type").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    sha256Checksum: text("sha256_checksum").notNull(),
    issueDate: timestamp("issue_date", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    status: documentStatusEnum("status").notNull().default("SUBMITTED"),
    reviewedBy: uuid("reviewed_by").references(() => userProfiles.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    purgeAfterAt: timestamp("purge_after_at", { withTimezone: true }), // PECA data minimization
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_docs_org_status_idx").on(t.organizationId, t.status)]
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(), // REFRESH | PASSWORD_RESET | EMAIL_VERIFY
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_tokens_user_purpose_idx").on(t.userId, t.purpose)]
);

// --- 2. Food Categories & Donations ---

export const foodCategories = pgTable("food_categories", {
  id: text("id").primaryKey(), // e.g., COOKED_MEALS, BAKERY_FINISHED, DAIRY_PRODUCTS
  displayName: text("display_name").notNull(),
  requires15PctShelfLifeCheck: boolean("requires_15pct_shelf_life_check").notNull().default(false),
  eligibilityNotes: text("eligibility_notes"),
});

export const donations = pgTable(
  "donations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    donorOrganizationId: uuid("donor_organization_id")
      .notNull()
      .references(() => organizations.id),
    pickupLocationId: uuid("pickup_location_id")
      .notNull()
      .references(() => organizationLocations.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => userProfiles.id),
    categoryId: text("category_id")
      .notNull()
      .references(() => foodCategories.id),
    title: text("title").notNull(),
    description: text("description"),
    totalQuantity: numeric("total_quantity", { precision: 12, scale: 3 }).notNull(),
    committedQuantity: numeric("committed_quantity", { precision: 12, scale: 3 })
      .notNull()
      .default("0"),
    collectedQuantity: numeric("collected_quantity", { precision: 12, scale: 3 })
      .notNull()
      .default("0"),
    quantityUnit: quantityUnitEnum("quantity_unit").notNull(),
    storageCondition: storageConditionEnum("storage_condition").notNull(),
    packagingCondition: text("packaging_condition").notNull(),
    ingredientsSummary: text("ingredients_summary"),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    preparedAt: timestamp("prepared_at", { withTimezone: true }).notNull(),
    foodExpiryAt: timestamp("food_expiry_at", { withTimezone: true }).notNull(),
    collectionDeadline: timestamp("collection_deadline", { withTimezone: true }).notNull(),
    autoAcceptVerifiedNgos: boolean("auto_accept_verified_ngos").notNull().default(false),
    donorSafetyAttestedAt: timestamp("donor_safety_attested_at", { withTimezone: true }),
    status: donationStatusEnum("status").notNull().default("DRAFT"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    expiryRiskNudgeSentAt: timestamp("expiry_risk_nudge_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("donations_status_deadline_idx").on(t.status, t.collectionDeadline),
    index("donations_donor_created_idx").on(t.donorOrganizationId, t.createdAt),
    check("donations_total_qty_positive", sql`${t.totalQuantity} > 0`),
    check("donations_committed_non_negative", sql`${t.committedQuantity} >= 0`),
    check("donations_collected_non_negative", sql`${t.collectedQuantity} >= 0`),
    check("donations_collected_lte_committed", sql`${t.collectedQuantity} <= ${t.committedQuantity}`),
    check("donations_committed_lte_total", sql`${t.committedQuantity} <= ${t.totalQuantity}`),
    check("donations_deadline_lte_expiry", sql`${t.collectionDeadline} <= ${t.foodExpiryAt}`),
    check("donations_prepared_lt_expiry", sql`${t.preparedAt} < ${t.foodExpiryAt}`),
  ]
);

export const donationImages = pgTable(
  "donation_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    donationId: uuid("donation_id")
      .notNull()
      .references(() => donations.id, { onDelete: "cascade" }),
    objectKey: text("object_key").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    altText: text("alt_text"),
    detectedMimeType: text("detected_mime_type").notNull(),
    exifStripped: boolean("exif_stripped").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("donation_images_donation_idx").on(t.donationId)]
);

// --- 3. Reservations, Idempotency & Collection Handover ---

export const reservations = pgTable(
  "reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    donationId: uuid("donation_id")
      .notNull()
      .references(() => donations.id),
    recipientOrganizationId: uuid("recipient_organization_id")
      .notNull()
      .references(() => organizations.id),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => userProfiles.id),
    requestedQuantity: numeric("requested_quantity", { precision: 12, scale: 3 }).notNull(),
    collectedQuantity: numeric("collected_quantity", { precision: 12, scale: 3 })
      .notNull()
      .default("0"),
    quantityUnit: quantityUnitEnum("quantity_unit").notNull(),
    status: reservationStatusEnum("status").notNull().default("REQUESTED"),
    allocationReleased: boolean("allocation_released").notNull().default(false),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    donorReportedQuantity: numeric("donor_reported_quantity", { precision: 12, scale: 3 }),
    donorConfirmedHandoverAt: timestamp("donor_confirmed_handover_at", { withTimezone: true }),
    recipientConfirmedReceiptAt: timestamp("recipient_confirmed_receipt_at", {
      withTimezone: true,
    }),
    collectorName: text("collector_name"),
    collectorPhone: text("collector_phone"),
    decisionBy: uuid("decision_by").references(() => userProfiles.id),
    decisionAt: timestamp("decision_at", { withTimezone: true }),
    decisionReason: text("decision_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reservations_donation_status_idx").on(t.donationId, t.status),
    index("reservations_recipient_created_idx").on(t.recipientOrganizationId, t.createdAt),
    index("reservations_hold_expires_idx").on(t.holdExpiresAt),
    check("reservations_requested_positive", sql`${t.requestedQuantity} > 0`),
    check("reservations_collected_non_negative", sql`${t.collectedQuantity} >= 0`),
    check(
      "reservations_collected_lte_requested",
      sql`${t.collectedQuantity} <= ${t.requestedQuantity}`
    ),
  ]
);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => userProfiles.id),
    endpoint: text("endpoint").notNull(),
    requestHash: text("request_hash").notNull(),
    // Null while the first request is still in flight (claim row).
    responseStatus: integer("response_status"),
    responseBody: jsonb("response_body"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("idempotency_key_actor_endpoint_uidx").on(t.key, t.actorId, t.endpoint),
    index("idempotency_expires_idx").on(t.expiresAt),
  ]
);

export const collectionTokens = pgTable(
  "collection_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    qrTokenHash: text("qr_token_hash").notNull().unique(),
    fallbackPinHash: text("fallback_pin_hash").notNull(),
    collectorName: text("collector_name"),
    failedPinAttempts: integer("failed_pin_attempts").notNull().default(0),
    issuedBy: uuid("issued_by")
      .notNull()
      .references(() => userProfiles.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("collection_tokens_reservation_idx").on(t.reservationId)]
);

export const collectionEvents = pgTable(
  "collection_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id),
    actorId: uuid("actor_id").references(() => userProfiles.id), // Null for system expiry worker
    eventType: text("event_type").notNull(), // STATE_TRANSITION | QR_VERIFIED | DONOR_HANDOVER | RECIPIENT_RECEIPT | DISPUTE_OPENED | DISPUTE_RESOLVED | UNCOLLECTED_EXPIRED
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    observedQuantity: numeric("observed_quantity", { precision: 12, scale: 3 }),
    notes: text("notes"),
    evidenceObjectKey: text("evidence_object_key"),
    happenedAt: timestamp("happened_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("collection_events_res_time_idx").on(t.reservationId, t.happenedAt)]
);

// --- 4. Notifications, Outbox, Web Push & Audit Logs ---

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_created_idx").on(t.userId, t.createdAt)]
);

export const notificationOutbox = pgTable(
  "notification_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventKey: text("event_key").notNull().unique(),
    channel: outboxChannelEnum("channel").notNull(),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    payload: jsonb("payload").notNull(),
    status: outboxStatusEnum("status").notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("outbox_status_next_attempt_idx").on(t.status, t.nextAttemptAt)]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dhKey: text("p256dh_key").notNull(),
    authKey: text("auth_key").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => userProfiles.id),
    organizationId: uuid("organization_id").references(() => organizations.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    correlationId: text("correlation_id").notNull(),
    reason: text("reason"),
    beforeSummary: jsonb("before_summary"),
    afterSummary: jsonb("after_summary"),
    happenedAt: timestamp("happened_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_logs_entity_time_idx").on(t.entityType, t.entityId, t.happenedAt),
    index("audit_logs_actor_time_idx").on(t.actorId, t.happenedAt),
  ]
);
