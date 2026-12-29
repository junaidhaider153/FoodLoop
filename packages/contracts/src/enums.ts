import { z } from "zod";

export const SystemRoleSchema = z.enum(["USER", "ADMIN", "SUPER_ADMIN"]);
export type SystemRole = z.infer<typeof SystemRoleSchema>;

export const OrganizationTypeSchema = z.enum(["FOOD_DONOR", "RECIPIENT_NGO"]);
export type OrganizationType = z.infer<typeof OrganizationTypeSchema>;

export const VerificationStatusSchema = z.enum([
  "PENDING_SUBMISSION",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const OrgMemberRoleSchema = z.enum(["ORG_ADMIN", "ORG_MEMBER"]);
export type OrgMemberRole = z.infer<typeof OrgMemberRoleSchema>;

export const QuantityUnitSchema = z.enum(["kg", "litre", "portion", "pack", "box", "tray"]);
export type QuantityUnit = z.infer<typeof QuantityUnitSchema>;

export const StorageConditionSchema = z.enum([
  "AMBIENT",
  "CHILLED_0_TO_5C",
  "FROZEN_BELOW_MINUS_18C",
  "HOT_HELD_ABOVE_60C",
]);
export type StorageCondition = z.infer<typeof StorageConditionSchema>;

export const DonationStatusSchema = z.enum([
  "DRAFT",
  "PUBLISHED",
  "WITHDRAWN",
  "EXPIRED",
  "ARCHIVED",
]);
export type DonationStatus = z.infer<typeof DonationStatusSchema>;

export const ReservationStatusSchema = z.enum([
  "REQUESTED",
  "ACCEPTED",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
  "DISPUTED",
]);
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;

export const FoodCategoryIdSchema = z.enum([
  "COOKED_MEALS",
  "BAKERY_FINISHED",
  "DOUGH_BASED",
  "DAIRY_PRODUCTS",
  "SWEETS_CONFECTIONERY",
  "PACKAGED_GROCERY",
  "FRESH_PRODUCE",
]);
export type FoodCategoryId = z.infer<typeof FoodCategoryIdSchema>;

export const DocumentTypeSchema = z.enum([
  "PFA_LICENSE",
  "PCC_CERTIFICATE",
  "SECP_OR_SOCIETY_REG",
  "BUSINESS_TAX_NTN",
  "REPRESENTATIVE_ID",
  "OTHER",
]);
export type DocumentType = z.infer<typeof DocumentTypeSchema>;

export const ErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "ORG_NOT_VERIFIED",
  "NOT_FOUND",
  "INSUFFICIENT_QUANTITY",
  "LISTING_EXPIRED",
  "INVALID_STATE_TRANSITION",
  "IDEMPOTENCY_PAYLOAD_MISMATCH",
  "HOLD_LIMIT_REACHED",
  "COLLECTION_TOKEN_INVALID",
  "RATE_LIMITED",
  "RESOURCE_BUSY",
  "INTERNAL_ERROR",
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
