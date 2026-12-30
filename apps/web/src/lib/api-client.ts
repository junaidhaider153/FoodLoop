import type {
  AiFeatureStatus,
  DocumentType,
  DonationStatus,
  ErrorCode,
  ExpiryRiskTriageResponse,
  ExtractedListingDraftResponse,
  FoodCategoryId,
  OrganizationType,
  OrgMemberRole,
  QuantityUnit,
  ReservationStatus,
  StorageCondition,
  SystemRole,
  VerificationStatus,
} from "@foodloop/contracts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | string;
  readonly correlationId?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    correlationId?: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.correlationId = correlationId;
    this.details = details;
    this.name = "ApiError";
  }
}

export interface UserOrgMembership {
  organizationId: string;
  organizationType: OrganizationType;
  displayName: string;
  orgRole: OrgMemberRole;
  verificationStatus: VerificationStatus;
  verificationExpiresAt: string | null;
  isCurrentlyApproved: boolean;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  preferredLocale: string;
  systemRole: SystemRole;
  accountStatus: "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
  emailVerifiedAt: string | null;
  memberships: UserOrgMembership[];
}

export interface AuthResponse {
  accessToken: string;
  user: AuthenticatedUser;
}

export interface OrganizationLocationDto {
  id: string;
  label: string;
  city: string;
  areaPublicLabel: string;
  exactAddress?: string;
  pickupInstructions?: string | null;
  lat?: number;
  lng?: number;
  publicLat: number;
  publicLng: number;
  isPrimary: boolean;
}

export interface VerificationDocumentSummaryDto {
  id: string;
  docType: DocumentType;
  detectedMimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  status: string;
  issueDate: string | null;
  expiresAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface OrganizationDetailDto {
  id: string;
  type: OrganizationType;
  legalName?: string;
  displayName: string;
  regionPackId: string;
  pfaLicenseNumber?: string | null;
  pccRegistrationNumber?: string | null;
  secondaryRegistrationNo?: string | null;
  contactPhone?: string;
  contactEmail?: string;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  verificationExpiresAt: string | null;
  autoAcceptVerifiedNgos?: boolean;
  suspensionReason?: string | null;
  latestRejectionReason?: string | null;
  primaryLocation: OrganizationLocationDto | null;
  documents?: VerificationDocumentSummaryDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrgQueueItem {
  id: string;
  type: OrganizationType;
  legalName: string;
  displayName: string;
  regionPackId: string;
  pfaLicenseNumber: string | null;
  pccRegistrationNumber: string | null;
  secondaryRegistrationNo: string | null;
  contactPhone: string;
  contactEmail: string;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  verificationExpiresAt: string | null;
  suspensionReason: string | null;
  primaryLocation: {
    city: string;
    areaPublicLabel: string;
    exactAddress: string;
  } | null;
  documentCount: number;
  documents: VerificationDocumentSummaryDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrgQueueResponse {
  page: number;
  pageSize: number;
  total: number;
  verifiedBadgeDisclaimer: string;
  items: AdminOrgQueueItem[];
}

export interface FoodCategoryDto {
  id: FoodCategoryId;
  displayName: string;
  requires15PctShelfLifeCheck: boolean;
  eligibilityNotes: string | null;
}

export interface DonationDto {
  id: string;
  donorOrganizationId: string;
  pickupLocationId: string;
  createdBy: string;
  categoryId: FoodCategoryId;
  title: string;
  description: string | null;
  totalQuantity: string;
  committedQuantity: string;
  collectedQuantity: string;
  availableQuantity: string;
  quantityUnit: QuantityUnit;
  storageCondition: StorageCondition;
  packagingCondition: string;
  ingredientsSummary: string | null;
  allergens: string[];
  preparedAt: string;
  foodExpiryAt: string;
  collectionDeadline: string;
  autoAcceptVerifiedNgos: boolean;
  donorSafetyAttestedAt: string | null;
  status: DonationStatus;
  publishedAt: string | null;
  pickupLocation: {
    city: string;
    areaPublicLabel: string;
    publicLat: number;
    publicLng: number;
    exactAddress?: string;
    pickupInstructions?: string | null;
    lat?: number;
    lng?: number;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReservationDetailDto {
  id: string;
  donationId: string;
  recipientOrganizationId: string;
  requestedBy: string;
  requestedQuantity: string;
  collectedQuantity: string;
  quantityUnit: QuantityUnit;
  status: ReservationStatus;
  allocationReleased: boolean;
  holdExpiresAt: string | null;
  donorReportedQuantity: string | null;
  donorConfirmedHandoverAt: string | null;
  recipientConfirmedReceiptAt: string | null;
  collectorName: string | null;
  collectorPhone: string | null;
  decisionBy: string | null;
  decisionAt: string | null;
  decisionReason: string | null;
  donationTitle: string;
  donorOrganizationId: string;
  donorDisplayName: string;
  recipientDisplayName: string;
  collectionDeadline: string;
  foodExpiryAt: string;
  pickupLocation: {
    city: string;
    areaPublicLabel: string;
    publicLat: number;
    publicLng: number;
    exactAddress?: string;
    pickupInstructions?: string | null;
    lat?: number;
    lng?: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResponse<T> {
  page: number;
  pageSize: number;
  total: number;
  items: T[];
}

export interface NearbyDonationDto {
  id: string;
  title: string;
  description: string | null;
  categoryId: FoodCategoryId;
  quantityUnit: QuantityUnit;
  totalQuantity: string;
  availableQuantity: string;
  storageCondition: StorageCondition;
  packagingCondition: string;
  allergens: string[];
  collectionDeadline: string;
  foodExpiryAt: string;
  autoAcceptVerifiedNgos: boolean;
  publishedAt: string | null;
  donorDisplayName: string;
  city: string;
  areaPublicLabel: string;
  publicLat: number;
  publicLng: number;
  distanceMeters: number;
}

export interface NotificationDto {
  id: string;
  eventType: string;
  entityType: string;
  entityId: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationInboxResponse extends PaginatedResponse<NotificationDto> {
  unreadCount: number;
}

export interface PickupPassDto {
  reservationId: string;
  qrToken: string;
  fallbackPin: string;
  expiresAt: string;
}

export interface ConfirmCollectionResponseDto {
  id: string;
  status: ReservationStatus;
  donorReportedQuantity: string | null;
  donorConfirmedHandoverAt: string | null;
  recipientConfirmedReceiptAt: string | null;
  collectedQuantity: string;
  uncollectedRemainder?: string;
  uncollectedExpired?: boolean;
}

export interface OpenDisputeResponseDto {
  id: string;
  status: ReservationStatus;
  reason: string;
}

export interface AdminDisputeEventDto {
  id: string;
  actorId: string | null;
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  observedQuantity: string | null;
  notes: string | null;
  createdAt: string;
}

export interface AdminDisputeItemDto {
  id: string;
  donationId: string;
  donationTitle: string;
  donorOrganizationId: string;
  donorDisplayName: string;
  recipientOrganizationId: string;
  recipientDisplayName: string;
  requestedQuantity: string;
  donorReportedQuantity: string | null;
  collectedQuantity: string;
  quantityUnit: QuantityUnit;
  status: ReservationStatus;
  allocationReleased: boolean;
  donorConfirmedHandoverAt: string | null;
  recipientConfirmedReceiptAt: string | null;
  decisionReason: string | null;
  collectionDeadline: string;
  createdAt: string;
  updatedAt: string;
  events: AdminDisputeEventDto[];
}

export interface ResolveDisputeResponseDto {
  id: string;
  status: ReservationStatus;
  collectedQuantity: string;
  uncollectedRemainder?: string;
  uncollectedExpired?: boolean;
  allocationReleased: boolean;
  reason: string;
}

export interface ImpactUnitTotalDto {
  quantityUnit: QuantityUnit;
  totalCollected: string;
  completedReservationsCount: number;
}

export interface ImpactAnalyticsDto {
  from: string | null;
  to: string | null;
  timezone: string;
  completedReservationsCount: number;
  totalsByUnit: ImpactUnitTotalDto[];
  unitIntegrityNote: string;
}

export interface PfaSchedulePreviewDto {
  from: string;
  to: string;
  timezone: string;
  columns: string[];
  columnsVerifiedAgainstGazette: boolean;
  disclaimer: string;
  rowCount: number;
  rows: Record<string, string>[];
}

// Access token kept strictly in memory (TDD §7; never persisted to localStorage)
let inMemoryAccessToken: string | null = null;
let inflightRefresh: Promise<AuthResponse | null> | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const json = (await res.json()) as {
      error?: {
        code?: string;
        message?: string;
        correlationId?: string;
        details?: Record<string, unknown>;
      };
    };
    if (json.error) {
      return new ApiError(
        res.status,
        json.error.code ?? "INTERNAL_ERROR",
        json.error.message ?? res.statusText,
        json.error.correlationId,
        json.error.details
      );
    }
  } catch {
    // Non-JSON response fallback
  }
  return new ApiError(res.status, "INTERNAL_ERROR", res.statusText || "Request failed");
}

async function attemptSilentRefresh(): Promise<AuthResponse | null> {
  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      try {
        const res = await fetch("/api/v1/auth/refresh", {
          method: "POST",
          credentials: "include",
        });
        if (!res.ok) {
          inMemoryAccessToken = null;
          return null;
        }
        const data = (await res.json()) as AuthResponse;
        inMemoryAccessToken = data.accessToken;
        return data;
      } catch {
        return null;
      } finally {
        inflightRefresh = null;
      }
    })();
  }
  return inflightRefresh;
}

async function apiFetch<T>(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    formData?: FormData;
    headers?: Record<string, string>;
    skipAuthRefresh?: boolean;
  }
): Promise<T> {
  const buildHeaders = (): Record<string, string> => {
    const h: Record<string, string> = { ...(options?.headers ?? {}) };
    if (inMemoryAccessToken) {
      h.Authorization = `Bearer ${inMemoryAccessToken}`;
    }
    if (options?.body !== undefined && !options.formData) {
      h["Content-Type"] = "application/json";
    }
    return h;
  };

  const doFetch = () =>
    fetch(`/api/v1${path}`, {
      method: options?.method ?? "GET",
      credentials: "include",
      headers: buildHeaders(),
      body: options?.formData
        ? options.formData
        : options?.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });

  let res = await doFetch();
  if (res.status === 401 && !options?.skipAuthRefresh && !path.startsWith("/auth/")) {
    const refreshed = await attemptSilentRefresh();
    if (refreshed) {
      res = await doFetch();
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as T;
}

export const apiClient = {
  // --- Auth & User Profile ---
  async register(body: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    preferredLocale?: "en" | "ur";
  }): Promise<AuthResponse> {
    const data = await apiFetch<AuthResponse>("/auth/register", {
      method: "POST",
      body,
      skipAuthRefresh: true,
    });
    setAccessToken(data.accessToken);
    return data;
  },

  async login(body: { email: string; password: string }): Promise<AuthResponse> {
    const data = await apiFetch<AuthResponse>("/auth/login", {
      method: "POST",
      body,
      skipAuthRefresh: true,
    });
    setAccessToken(data.accessToken);
    return data;
  },

  async refresh(): Promise<AuthResponse | null> {
    return attemptSilentRefresh();
  },

  async logout(): Promise<void> {
    try {
      await apiFetch<{ loggedOut: boolean }>("/auth/logout", {
        method: "POST",
        skipAuthRefresh: true,
      });
    } finally {
      setAccessToken(null);
    }
  },

  forgotPassword(email: string): Promise<{ accepted: boolean }> {
    return apiFetch("/auth/password/forgot", {
      method: "POST",
      body: { email },
      skipAuthRefresh: true,
    });
  },

  resetPassword(token: string, newPassword: string): Promise<{ reset: boolean }> {
    return apiFetch("/auth/password/reset", {
      method: "POST",
      body: { token, newPassword },
      skipAuthRefresh: true,
    });
  },

  verifyEmail(token: string): Promise<{ verified: boolean }> {
    return apiFetch("/auth/email/verify", {
      method: "POST",
      body: { token },
      skipAuthRefresh: true,
    });
  },

  getMe(): Promise<AuthenticatedUser> {
    return apiFetch("/users/me");
  },

  updateMe(body: {
    fullName?: string;
    phone?: string | null;
    preferredLocale?: "en" | "ur";
  }): Promise<AuthenticatedUser> {
    return apiFetch("/users/me", { method: "PATCH", body });
  },

  // --- Organizations & Verification ---
  createOrganization(body: {
    type: OrganizationType;
    legalName: string;
    displayName: string;
    regionPackId?: string;
    pfaLicenseNumber?: string;
    pccRegistrationNumber?: string;
    secondaryRegistrationNo?: string;
    contactPhone: string;
    contactEmail: string;
    primaryLocation: {
      label?: string;
      city: string;
      areaPublicLabel: string;
      exactAddress: string;
      pickupInstructions?: string;
      lat: number;
      lng: number;
    };
  }): Promise<OrganizationDetailDto> {
    return apiFetch("/organizations", { method: "POST", body });
  },

  getMyOrganizations(): Promise<OrganizationDetailDto[]> {
    return apiFetch("/organizations/me");
  },

  updateOrganization(
    organizationId: string,
    body: Record<string, unknown>
  ): Promise<OrganizationDetailDto> {
    return apiFetch(`/organizations/${organizationId}`, { method: "PATCH", body });
  },

  updateOrganizationSettings(
    organizationId: string,
    body: {
      aiAssistantOptIn?: boolean;
      autoAcceptVerifiedNgos?: boolean;
      whatsappWebhookUrl?: string | null;
    }
  ): Promise<OrganizationDetailDto> {
    return apiFetch(`/organizations/${organizationId}/settings`, { method: "PATCH", body });
  },

  uploadVerificationDocument(
    organizationId: string,
    input: { file: File; docType: DocumentType; issueDate?: string; expiresAt?: string }
  ): Promise<VerificationDocumentSummaryDto> {
    const formData = new FormData();
    formData.append("file", input.file);
    formData.append("docType", input.docType);
    if (input.issueDate) formData.append("issueDate", input.issueDate);
    if (input.expiresAt) formData.append("expiresAt", input.expiresAt);
    return apiFetch(`/organizations/${organizationId}/verification/documents`, {
      method: "POST",
      formData,
    });
  },

  submitOrganizationVerification(
    organizationId: string
  ): Promise<{ id: string; verificationStatus: VerificationStatus }> {
    return apiFetch(`/organizations/${organizationId}/verification/submit`, { method: "POST" });
  },

  // --- Admin Verification Queue ---
  listAdminOrganizations(params?: {
    status?: string;
    type?: string;
    page?: number;
    pageSize?: number;
  }): Promise<AdminOrgQueueResponse> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.type) qs.set("type", params.type);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/admin/organizations${suffix}`);
  },

  getAdminDocumentSignedUrl(
    docId: string
  ): Promise<{ docId: string; url: string; expiresAt: string; detectedMimeType: string }> {
    return apiFetch(`/admin/documents/${docId}/signed-url`);
  },

  decideAdminVerification(
    organizationId: string,
    body: {
      decision: "APPROVED" | "REJECTED" | "SUSPENDED";
      reason: string;
      nactaProscribedListChecked: boolean;
      pccQrOrPortalChecked?: boolean;
      documentAuthenticityReviewed?: boolean;
      verificationExpiresAt?: string;
    }
  ): Promise<{
    id: string;
    verificationStatus: VerificationStatus;
    withdrawnListings: number;
    cancelledReservations: number;
    preservedHandedOverReservations: number;
  }> {
    return apiFetch(`/admin/organizations/${organizationId}/verification`, {
      method: "PATCH",
      body,
    });
  },

  // --- Donations ---
  listCategories(): Promise<FoodCategoryDto[]> {
    return apiFetch("/categories");
  },

  createDonation(body: {
    pickupLocationId: string;
    categoryId: FoodCategoryId;
    title: string;
    description?: string;
    totalQuantity: number;
    quantityUnit: QuantityUnit;
    storageCondition: StorageCondition;
    packagingCondition: string;
    ingredientsSummary?: string;
    allergens?: string[];
    preparedAt: string;
    foodExpiryAt: string;
    collectionDeadline: string;
    autoAcceptVerifiedNgos?: boolean;
    donorSafetyAttested: true;
  }): Promise<DonationDto> {
    return apiFetch("/donations", { method: "POST", body });
  },

  listMyDonations(params?: {
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<DonationDto>> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/donations/mine${suffix}`);
  },

  getDonation(donationId: string): Promise<DonationDto> {
    return apiFetch(`/donations/${donationId}`);
  },

  publishDonation(donationId: string): Promise<DonationDto> {
    return apiFetch(`/donations/${donationId}/publish`, { method: "POST" });
  },

  withdrawDonation(donationId: string, reason: string): Promise<DonationDto> {
    return apiFetch(`/donations/${donationId}/withdraw`, {
      method: "POST",
      body: { reason },
    });
  },

  // --- Reservations ---
  createReservation(
    donationId: string,
    idempotencyKey: string,
    body: {
      requestedQuantity: number;
      collectorName?: string;
      collectorPhone?: string;
    }
  ): Promise<ReservationDetailDto> {
    return apiFetch(`/donations/${donationId}/reservations`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body,
    });
  },

  listReservations(params?: {
    status?: string;
    donationId?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<ReservationDetailDto>> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.donationId) qs.set("donationId", params.donationId);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/reservations${suffix}`);
  },

  getReservation(reservationId: string): Promise<ReservationDetailDto> {
    return apiFetch(`/reservations/${reservationId}`);
  },

  acceptReservation(reservationId: string): Promise<ReservationDetailDto> {
    return apiFetch(`/reservations/${reservationId}/accept`, { method: "POST" });
  },

  declineReservation(reservationId: string, reason?: string): Promise<ReservationDetailDto> {
    return apiFetch(`/reservations/${reservationId}/decline`, {
      method: "POST",
      body: reason ? { reason } : {},
    });
  },

  markReservationReady(reservationId: string): Promise<ReservationDetailDto> {
    return apiFetch(`/reservations/${reservationId}/ready`, { method: "POST" });
  },

  cancelReservation(reservationId: string, reason?: string): Promise<ReservationDetailDto> {
    return apiFetch(`/reservations/${reservationId}/cancel`, {
      method: "POST",
      body: reason ? { reason } : {},
    });
  },

  // --- Discovery (PostGIS fuzzed public_location only) ---
  findNearbyDonations(params: {
    lat: number;
    lng: number;
    radiusMeters?: number;
    categoryId?: FoodCategoryId | "";
    minAvailableQuantity?: number;
    sort?: "nearest" | "soonest_deadline" | "newest";
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<NearbyDonationDto>> {
    const qs = new URLSearchParams();
    qs.set("lat", String(params.lat));
    qs.set("lng", String(params.lng));
    if (params.radiusMeters !== undefined) qs.set("radiusMeters", String(params.radiusMeters));
    if (params.categoryId) qs.set("categoryId", params.categoryId);
    if (params.minAvailableQuantity !== undefined) {
      qs.set("minAvailableQuantity", String(params.minAvailableQuantity));
    }
    if (params.sort) qs.set("sort", params.sort);
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("pageSize", String(params.pageSize));
    return apiFetch(`/donations/nearby?${qs.toString()}`);
  },

  // --- Notifications & Web Push ---
  listNotifications(params?: {
    unreadOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<NotificationInboxResponse> {
    const qs = new URLSearchParams();
    if (params?.unreadOnly) qs.set("unreadOnly", "true");
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/notifications${suffix}`);
  },

  markNotificationRead(notificationId: string): Promise<{ id: string; readAt: string }> {
    return apiFetch(`/notifications/${notificationId}/read`, { method: "PATCH" });
  },

  registerPushSubscription(body: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    userAgent?: string;
  }): Promise<{ id: string; endpoint: string; createdAt: string }> {
    return apiFetch("/push-subscriptions", { method: "POST", body });
  },

  // --- Delegated Pickup Pass, Two-Party Handover & Disputes ---
  issuePickupPass(reservationId: string): Promise<PickupPassDto> {
    return apiFetch(`/reservations/${reservationId}/pickup-pass`, { method: "POST" });
  },

  confirmCollection(
    reservationId: string,
    body: {
      qrToken?: string;
      fallbackPin?: string;
      actualQuantity: number;
      notes?: string;
    }
  ): Promise<ConfirmCollectionResponseDto> {
    return apiFetch(`/reservations/${reservationId}/collection/confirm`, {
      method: "POST",
      body,
    });
  },

  openDispute(
    reservationId: string,
    body: {
      reason: string;
      observedQuantity?: number;
      evidenceObjectKey?: string;
    }
  ): Promise<OpenDisputeResponseDto> {
    return apiFetch(`/reservations/${reservationId}/disputes`, {
      method: "POST",
      body,
    });
  },

  // --- Admin Disputes (T3.3) ---
  listAdminDisputes(params?: {
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<AdminDisputeItemDto>> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/admin/disputes${suffix}`);
  },

  resolveAdminDispute(
    reservationId: string,
    body: {
      outcome: "COMPLETED" | "CANCELLED";
      finalQuantity?: number;
      reason: string;
    }
  ): Promise<ResolveDisputeResponseDto> {
    return apiFetch(`/admin/disputes/${reservationId}/resolve`, {
      method: "PATCH",
      body,
    });
  },

  // --- PFA Schedule I/II Exports & Completed-Only Impact Analytics (T3.4) ---
  getImpactAnalytics(params?: {
    from?: string;
    to?: string;
    organizationId?: string;
  }): Promise<ImpactAnalyticsDto> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.organizationId) qs.set("organizationId", params.organizationId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/analytics/impact${suffix}`);
  },

  getPfaSchedulePreview(params: {
    from: string;
    to: string;
    organizationId?: string;
  }): Promise<PfaSchedulePreviewDto> {
    const qs = new URLSearchParams({ format: "json", from: params.from, to: params.to });
    if (params.organizationId) qs.set("organizationId", params.organizationId);
    return apiFetch(`/reports/donations?${qs.toString()}`);
  },

  async fetchPfaScheduleCsv(params: {
    from: string;
    to: string;
    organizationId?: string;
  }): Promise<{ csvText: string; filename: string }> {
    const qs = new URLSearchParams({ format: "csv", from: params.from, to: params.to });
    if (params.organizationId) qs.set("organizationId", params.organizationId);
    const doFetch = () =>
      fetch(`/api/v1/reports/donations?${qs.toString()}`, {
        method: "GET",
        credentials: "include",
        headers: inMemoryAccessToken ? { Authorization: `Bearer ${inMemoryAccessToken}` } : {},
      });

    let res = await doFetch();
    if (res.status === 401) {
      const refreshed = await attemptSilentRefresh();
      if (refreshed) res = await doFetch();
    }
    if (!res.ok) {
      throw await parseErrorResponse(res);
    }
    return {
      csvText: await res.text(),
      filename: `foodloop-pfa-schedule-${params.from}-to-${params.to}.csv`,
    };
  },

  // --- Phase 4 Opt-In AI Assistant (T4.1–T4.3) ---
  getAiStatus(): Promise<AiFeatureStatus> {
    return apiFetch("/ai/status");
  },

  extractListingDraft(body: {
    rawText: string;
    localeHint?: "auto" | "en" | "ur" | "roman-ur";
  }): Promise<ExtractedListingDraftResponse> {
    return apiFetch("/ai/extract-listing-draft", { method: "POST", body });
  },

  getListingExpiryTriage(donationId: string): Promise<ExpiryRiskTriageResponse> {
    return apiFetch(`/ai/listings/${donationId}/triage`);
  },
};
