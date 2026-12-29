"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FoodCategoryId } from "@foodloop/contracts";
import {
  apiClient,
  ApiError,
  type FoodCategoryDto,
  type NearbyDonationDto,
  type ReservationDetailDto,
} from "@/lib/api-client";

export interface CityPreset {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export const PUNJAB_CITY_PRESETS: readonly CityPreset[] = [
  { id: "lahore", label: "Lahore (Central)", lat: 31.5204, lng: 74.3587 },
  { id: "rawalpindi", label: "Rawalpindi", lat: 33.5651, lng: 73.0169 },
  { id: "faisalabad", label: "Faisalabad", lat: 31.4504, lng: 73.135 },
  { id: "multan", label: "Multan", lat: 30.1575, lng: 71.5249 },
  { id: "gujranwala", label: "Gujranwala", lat: 32.1877, lng: 74.1945 },
];

export type DiscoverySort = "nearest" | "soonest_deadline" | "newest";

export interface ReserveDraft {
  donation: NearbyDonationDto;
  requestedQuantity: string;
  collectorName: string;
  collectorPhone: string;
  idempotencyKey: string;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `res-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * NGO Nearby Surplus Discovery & Idempotent Reserve Sheet hook (T2.2).
 * Preserves the exact `Idempotency-Key` across network retries for the same reserve attempt
 * so retrying after transient connectivity loss creates at most one reservation.
 */
export function useDiscovery() {
  const [cityId, setCityId] = useState<string>("lahore");
  const [lat, setLat] = useState<number>(PUNJAB_CITY_PRESETS[0]!.lat);
  const [lng, setLng] = useState<number>(PUNJAB_CITY_PRESETS[0]!.lng);
  const [radiusMeters, setRadiusMeters] = useState<number>(10_000);
  const [categoryId, setCategoryId] = useState<FoodCategoryId | "">("");
  const [sort, setSort] = useState<DiscoverySort>("nearest");
  const [categories, setCategories] = useState<FoodCategoryDto[]>([]);

  const [items, setItems] = useState<NearbyDonationDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [geoBusy, setGeoBusy] = useState(false);
  const [reserveBusy, setReserveBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeReserve, setActiveReserve] = useState<ReserveDraft | null>(null);
  const [lastReservation, setLastReservation] = useState<ReservationDetailDto | null>(null);
  const initializedOrgCoords = useRef(false);

  // Load categories and default to the NGO's own primary public coordinates when available
  useEffect(() => {
    void (async () => {
      try {
        const [cats, myOrgs] = await Promise.all([
          apiClient.listCategories(),
          apiClient.getMyOrganizations().catch(() => []),
        ]);
        setCategories(cats);
        const ngoOrg = myOrgs.find((o) => o.type === "RECIPIENT_NGO");
        if (!initializedOrgCoords.current && ngoOrg?.primaryLocation) {
          initializedOrgCoords.current = true;
          setLat(ngoOrg.primaryLocation.publicLat);
          setLng(ngoOrg.primaryLocation.publicLng);
        }
      } catch {
        // Non-fatal; fallback Lahore coordinates remain active
      }
    })();
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.findNearbyDonations({
        lat,
        lng,
        radiusMeters,
        categoryId,
        sort,
        page: 1,
        pageSize: 50,
      });
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load nearby listings.");
    } finally {
      setLoading(false);
    }
  }, [lat, lng, radiusMeters, categoryId, sort]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectCity = useCallback((id: string) => {
    setCityId(id);
    const preset = PUNJAB_CITY_PRESETS.find((c) => c.id === id);
    if (preset) {
      setLat(preset.lat);
      setLng(preset.lng);
    }
  }, []);

  const useBrowserLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("Geolocation is not supported in this browser.");
      return;
    }
    setGeoBusy(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCityId("custom");
        setLat(Number(pos.coords.latitude.toFixed(5)));
        setLng(Number(pos.coords.longitude.toFixed(5)));
        setGeoBusy(false);
      },
      (geoErr) => {
        setError(`Location unavailable: ${geoErr.message}`);
        setGeoBusy(false);
      },
      { enableHighAccuracy: false, timeout: 10_000 }
    );
  }, []);

  const openReserveSheet = useCallback((donation: NearbyDonationDto) => {
    setError(null);
    setNotice(null);
    const defaultQty = Math.min(Number(donation.availableQuantity), 10);
    setActiveReserve({
      donation,
      requestedQuantity: String(defaultQty > 0 ? defaultQty : donation.availableQuantity),
      collectorName: "",
      collectorPhone: "",
      idempotencyKey: generateIdempotencyKey(),
    });
  }, []);

  const closeReserveSheet = useCallback(() => {
    setActiveReserve(null);
  }, []);

  /**
   * Changing the payload intentionally generates a fresh Idempotency-Key so the server
   * doesn't reject with 422 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD.
   * Retrying WITHOUT changing the payload keeps the exact same Idempotency-Key!
   */
  const updateReserveField = useCallback(
    (field: "requestedQuantity" | "collectorName" | "collectorPhone", value: string) => {
      setActiveReserve((prev) =>
        prev
          ? {
              ...prev,
              [field]: value,
              idempotencyKey: generateIdempotencyKey(),
            }
          : null
      );
    },
    []
  );

  const submitReservation = useCallback(async (): Promise<ReservationDetailDto | null> => {
    if (!activeReserve) return null;
    setReserveBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiClient.createReservation(
        activeReserve.donation.id,
        activeReserve.idempotencyKey,
        {
          requestedQuantity: Number(activeReserve.requestedQuantity),
          collectorName: activeReserve.collectorName.trim() || undefined,
          collectorPhone: activeReserve.collectorPhone.trim() || undefined,
        }
      );
      setLastReservation(created);
      setActiveReserve(null);
      setNotice(
        `Reserved ${created.requestedQuantity} ${created.quantityUnit} of "${created.donationTitle}" (status: ${created.status}).`
      );
      await refresh();
      return created;
    } catch (err) {
      // Keep activeReserve AND its idempotencyKey intact so the user can retry safely!
      setError(
        err instanceof ApiError
          ? `${err.code}: ${err.message}`
          : "Network error while reserving — you can safely retry without duplicating the hold."
      );
      return null;
    } finally {
      setReserveBusy(false);
    }
  }, [activeReserve, refresh]);

  return {
    cityId,
    selectCity,
    lat,
    lng,
    radiusMeters,
    setRadiusMeters,
    categoryId,
    setCategoryId,
    sort,
    setSort,
    categories,
    items,
    total,
    loading,
    geoBusy,
    reserveBusy,
    error,
    notice,
    activeReserve,
    lastReservation,
    refresh,
    useBrowserLocation,
    openReserveSheet,
    closeReserveSheet,
    updateReserveField,
    submitReservation,
  };
}
