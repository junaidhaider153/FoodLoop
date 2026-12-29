import { z } from "zod";
import { evaluatePfaShelfLife } from "./compliance.js";
import {
  DocumentTypeSchema,
  ErrorCodeSchema,
  FoodCategoryIdSchema,
  OrganizationTypeSchema,
  QuantityUnitSchema,
  StorageConditionSchema,
} from "./enums.js";

export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    correlationId: z.string().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

export const PositiveDecimalStringSchema = z
  .union([z.number().positive(), z.string().regex(/^\d+(\.\d{1,3})?$/)])
  .transform((v) => Number(v))
  .refine(
    (n) =>
      Number.isFinite(n) && n >= 0.001 && n <= 100000 && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6,
    { message: "Quantity must be 0.001 to 100,000 with at most 3 decimals" }
  );

export const CreateOrganizationBodySchema = z
  .object({
    type: OrganizationTypeSchema,
    legalName: z.string().trim().min(2).max(160),
    displayName: z.string().trim().min(2).max(120),
    regionPackId: z.string().trim().default("pk-punjab"),
    pfaLicenseNumber: z.string().trim().max(80).optional(),
    pccRegistrationNumber: z.string().trim().max(80).optional(),
    secondaryRegistrationNo: z.string().trim().max(80).optional(),
    contactPhone: z.string().trim().min(7).max(24),
    contactEmail: z.string().email(),
    primaryLocation: z
      .object({
        label: z.string().trim().min(2).max(80).default("Primary Branch"),
        city: z.string().trim().min(2).max(80),
        areaPublicLabel: z.string().trim().min(2).max(120),
        exactAddress: z.string().trim().min(5).max(300),
        pickupInstructions: z.string().trim().max(300).optional(),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .strict(),
  })
  .strict();

export const UpdateOrganizationBodySchema = z
  .object({
    legalName: z.string().trim().min(2).max(160).optional(),
    displayName: z.string().trim().min(2).max(120).optional(),
    pfaLicenseNumber: z.string().trim().max(80).nullable().optional(),
    pccRegistrationNumber: z.string().trim().max(80).nullable().optional(),
    secondaryRegistrationNo: z.string().trim().max(80).nullable().optional(),
    contactPhone: z.string().trim().min(7).max(24).optional(),
    contactEmail: z.string().email().optional(),
    autoAcceptVerifiedNgos: z.boolean().optional(),
    primaryLocation: z
      .object({
        label: z.string().trim().min(2).max(80).optional(),
        city: z.string().trim().min(2).max(80).optional(),
        areaPublicLabel: z.string().trim().min(2).max(120).optional(),
        exactAddress: z.string().trim().min(5).max(300).optional(),
        pickupInstructions: z.string().trim().max(300).nullable().optional(),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
      })
      .strict()
      .refine((loc) => (loc.lat === undefined) === (loc.lng === undefined), {
        message: "lat and lng must be provided together",
      })
      .optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one updatable field must be provided",
  });

export const UploadVerificationDocumentFieldsSchema = z
  .object({
    docType: DocumentTypeSchema,
    issueDate: z.string().datetime().optional(),
    expiresAt: z.string().datetime().optional(),
  })
  .strict();

export const CreateDonationBodySchema = z
  .object({
    pickupLocationId: z.string().uuid(),
    categoryId: FoodCategoryIdSchema,
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().max(1000).optional(),
    totalQuantity: PositiveDecimalStringSchema,
    quantityUnit: QuantityUnitSchema,
    storageCondition: StorageConditionSchema,
    packagingCondition: z.string().trim().min(2).max(200),
    ingredientsSummary: z.string().trim().max(500).optional(),
    allergens: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    preparedAt: z.string().datetime(),
    foodExpiryAt: z.string().datetime(),
    collectionDeadline: z.string().datetime(),
    autoAcceptVerifiedNgos: z.boolean().default(false),
    donorSafetyAttested: z.literal(true),
  })
  .refine((d) => new Date(d.collectionDeadline) <= new Date(d.foodExpiryAt), {
    message: "collectionDeadline must be at or before foodExpiryAt",
    path: ["collectionDeadline"],
  })
  .refine((d) => new Date(d.preparedAt) < new Date(d.foodExpiryAt), {
    message: "preparedAt must be earlier than foodExpiryAt",
    path: ["preparedAt"],
  })
  .superRefine((d, ctx) => {
    const now = Date.now();
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (new Date(d.preparedAt).getTime() > now + 5 * 60_000) issue("preparedAt", "preparedAt cannot be in the future");
    if (new Date(d.collectionDeadline).getTime() <= now) issue("collectionDeadline", "collectionDeadline must be in the future");
    const shelf = evaluatePfaShelfLife(d.categoryId, new Date(d.preparedAt), new Date(d.foodExpiryAt), new Date(d.collectionDeadline));
    if (!shelf.meetsThreshold) issue("collectionDeadline", "Pickup must end while at least 15% of shelf life remains");
    if (!["kg", "litre"].includes(d.quantityUnit) && !Number.isInteger(d.totalQuantity))
      issue("totalQuantity", "Counted units must be whole numbers");
  });

export const CreateReservationBodySchema = z.object({
  requestedQuantity: PositiveDecimalStringSchema,
  collectorName: z.string().trim().min(2).max(100).optional(),
  collectorPhone: z.string().trim().min(7).max(24).optional(),
});

export const ConfirmCollectionBodySchema = z
  .object({
    qrToken: z.string().min(16).max(128).optional(),
    fallbackPin: z.string().regex(/^\d{6}$/).optional(),
    actualQuantity: PositiveDecimalStringSchema,
    notes: z.string().trim().max(500).optional(),
  })
  .refine((d) => !(d.qrToken && d.fallbackPin), {
    message: "Provide either qrToken or fallbackPin, not both",
    path: ["fallbackPin"],
  });

export const WithdrawDonationBodySchema = z
  .object({
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const UpdateDonationBodySchema = z
  .object({
    pickupLocationId: z.string().uuid().optional(),
    categoryId: FoodCategoryIdSchema.optional(),
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    totalQuantity: PositiveDecimalStringSchema.optional(),
    quantityUnit: QuantityUnitSchema.optional(),
    storageCondition: StorageConditionSchema.optional(),
    packagingCondition: z.string().trim().min(2).max(200).optional(),
    ingredientsSummary: z.string().trim().max(500).nullable().optional(),
    allergens: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    preparedAt: z.string().datetime().optional(),
    foodExpiryAt: z.string().datetime().optional(),
    collectionDeadline: z.string().datetime().optional(),
    autoAcceptVerifiedNgos: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one updatable field must be provided",
  });

export const ReservationDecisionBodySchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
});

export const OpenDisputeBodySchema = z.object({
  reason: z.string().trim().min(5).max(500),
  observedQuantity: PositiveDecimalStringSchema.optional(),
  evidenceObjectKey: z.string().trim().min(3).max(300).optional(),
});

export const ResolveDisputeBodySchema = z
  .object({
    outcome: z.enum(["COMPLETED", "CANCELLED"]),
    finalQuantity: PositiveDecimalStringSchema.optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .refine((d) => d.outcome !== "COMPLETED" || d.finalQuantity !== undefined, {
    message: "finalQuantity is required when resolving a dispute as COMPLETED",
    path: ["finalQuantity"],
  });

export const NearbyDonationsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(500).max(50000).default(10000),
  categoryId: FoodCategoryIdSchema.optional(),
  minAvailableQuantity: z.coerce.number().positive().optional(),
  sort: z.enum(["nearest", "soonest_deadline", "newest"]).default("nearest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const AdminVerifyOrganizationBodySchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]),
    reason: z.string().trim().min(5).max(500),
    nactaProscribedListChecked: z.boolean(),
    pccQrOrPortalChecked: z.boolean().optional(),
    documentAuthenticityReviewed: z.boolean().optional(),
    verificationExpiresAt: z.string().datetime().optional(),
  })
  .strict()
  .refine((d) => d.decision !== "APPROVED" || d.nactaProscribedListChecked === true, {
    message: "NACTA proscribed-list check is mandatory before approving an organization",
    path: ["nactaProscribedListChecked"],
  });

// --- Auth & User Profile Schemas (strict anti-BOPLA validation, T1.1 / T-12) ---

export const LocaleSchema = z.enum(["en", "ur"]);
export type Locale = z.infer<typeof LocaleSchema>;

export const RegisterBodySchema = z
  .object({
    email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
    password: z.string().min(10).max(128),
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(24).optional(),
    preferredLocale: LocaleSchema.default("en"),
  })
  .strict();

export const LoginBodySchema = z
  .object({
    email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();

export const ForgotPasswordBodySchema = z
  .object({
    email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  })
  .strict();

export const ResetPasswordBodySchema = z
  .object({
    token: z.string().trim().min(16).max(256),
    newPassword: z.string().min(10).max(128),
  })
  .strict();

export const VerifyEmailBodySchema = z
  .object({
    token: z.string().trim().min(16).max(256),
  })
  .strict();

export const CreatePushSubscriptionBodySchema = z
  .object({
    endpoint: z.string().trim().url().max(1000),
    keys: z
      .object({
        p256dh: z.string().trim().min(10).max(500),
        auth: z.string().trim().min(8).max(200),
      })
      .strict(),
    userAgent: z.string().trim().max(300).optional(),
  })
  .strict();

export const UpdateMeBodySchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(7).max(24).nullable().optional(),
    preferredLocale: LocaleSchema.optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one updatable field must be provided",
  });
