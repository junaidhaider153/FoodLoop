export type Role = "DONOR" | "NGO";

export type ListingStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "COLLECTED"
  | "EXPIRED"
  | "CANCELLED";

export type ReservationStatus =
  | "RESERVED"
  | "COLLECTED"
  | "CANCELLED"
  | "EXPIRED";

export type FoodCategory =
  | "cooked"
  | "bakery"
  | "packaged"
  | "produce"
  | "other";

export interface User {
  id: string;
  role: Role;
  name: string;
  businessType: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  createdAt: string;
}

export interface Reservation {
  id: string;
  listingId: string;
  ngoId: string;
  quantity: number;
  pickupCode: string;
  status: ReservationStatus;
  reservedAt: string;
  collectedAt: string | null;
  ngo?: {
    id: string;
    name: string;
    phone: string | null;
  };
  listing?: Listing;
}

export interface Listing {
  id: string;
  donorId: string;
  title: string;
  description: string;
  category: FoodCategory;
  allergens: string[];
  unit: string;
  quantityTotal: number;
  quantityAvailable: number;
  pickupAddress: string;
  lat: number | null;
  lng: number | null;
  deadline: string;
  status: ListingStatus;
  safetyNote: string | null;
  aiSuggested: boolean;
  createdAt: string;
  distanceKm?: number | null;
  donor?: {
    id: string;
    name: string;
    businessType: string | null;
    phone?: string | null;
    address?: string | null;
  };
  reservations?: Reservation[];
}

export interface Notification {
  id: string;
  userId: string;
  message: string;
  type: "reserved" | "collected" | "expired" | "cancelled" | "info";
  listingId: string | null;
  read: boolean;
  createdAt: string;
}

export interface ImpactStatsResponse {
  mealsRescued: number;
  donors: number;
  ngos: number;
  totalListings: number;
  collectedReservations: number;
  expiredListings: number;
  byCategory: { category: string; meals: number }[];
  summary: string;
  summarySource: "ai" | "fallback";
}

export interface ParsedListingResponse {
  title: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
  allergens: string[];
  description: string;
  hours_safe: number;
  safety_note: string;
  suggestedDeadline: string;
  source: "ai" | "fallback";
}

const TOKEN_KEY = "foodloop_token";
const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}/api${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      (data as { error?: string }).error || `Request failed (${res.status})`
    );
  }

  return data as T;
}
