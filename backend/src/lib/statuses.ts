export const ROLES = {
  DONOR: "DONOR",
  NGO: "NGO",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const LISTING_STATUSES = {
  AVAILABLE: "AVAILABLE",
  RESERVED: "RESERVED",
  COLLECTED: "COLLECTED",
  EXPIRED: "EXPIRED",
  CANCELLED: "CANCELLED",
} as const;

export type ListingStatus =
  (typeof LISTING_STATUSES)[keyof typeof LISTING_STATUSES];

export const RESERVATION_STATUSES = {
  RESERVED: "RESERVED",
  COLLECTED: "COLLECTED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
} as const;

export type ReservationStatus =
  (typeof RESERVATION_STATUSES)[keyof typeof RESERVATION_STATUSES];

export const FOOD_CATEGORIES = [
  "cooked",
  "bakery",
  "packaged",
  "produce",
  "other",
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const NOTIFICATION_TYPES = {
  RESERVED: "reserved",
  COLLECTED: "collected",
  EXPIRED: "expired",
  CANCELLED: "cancelled",
  INFO: "info",
} as const;
