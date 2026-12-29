"use client";

import { useCallback, useEffect, useState } from "react";
import {
  apiClient,
  ApiError,
  type ConfirmCollectionResponseDto,
  type PickupPassDto,
  type ReservationDetailDto,
} from "@/lib/api-client";

/**
 * Delegated QR+PIN pickup pass, donor handover keypad, recipient receipt confirmation,
 * and post-handover dispute hook (T2.4).
 */
export function useHandover(reservationId: string) {
  const [reservation, setReservation] = useState<ReservationDetailDto | null>(null);
  const [pass, setPass] = useState<PickupPassDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await apiClient.getReservation(reservationId);
      setReservation(detail);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load reservation.");
    } finally {
      setLoading(false);
    }
  }, [reservationId]);

  useEffect(() => {
    if (reservationId) {
      void refresh();
    }
  }, [reservationId, refresh]);

  const issuePass = useCallback(async (): Promise<PickupPassDto | null> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const issued = await apiClient.issuePickupPass(reservationId);
      setPass(issued);
      setNotice("Single-use pickup pass generated. Share the 6-digit PIN or QR with your driver.");
      return issued;
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to generate pickup pass.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [reservationId]);

  const confirmDonorHandover = useCallback(
    async (input: {
      fallbackPin?: string;
      qrToken?: string;
      actualQuantity: number;
      notes?: string;
    }): Promise<ConfirmCollectionResponseDto | null> => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiClient.confirmCollection(reservationId, input);
        setNotice(
          `Donor handover confirmed (${res.donorReportedQuantity} units). Awaiting recipient receipt confirmation.`
        );
        await refresh();
        return res;
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Handover confirmation failed.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [reservationId, refresh]
  );

  const confirmRecipientReceipt = useCallback(
    async (input: {
      actualQuantity: number;
      notes?: string;
    }): Promise<ConfirmCollectionResponseDto | null> => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiClient.confirmCollection(reservationId, input);
        if (res.status === "COMPLETED") {
          setNotice(`Collection COMPLETED! Recorded ${res.collectedQuantity} collected.`);
        } else {
          setNotice(`Reservation updated to ${res.status} (quantity mismatch recorded for admin review).`);
        }
        await refresh();
        return res;
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Receipt confirmation failed.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [reservationId, refresh]
  );

  const openDispute = useCallback(
    async (reason: string, observedQuantity?: number): Promise<boolean> => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await apiClient.openDispute(reservationId, { reason, observedQuantity });
        setNotice("Dispute opened and sent to platform administrators.");
        await refresh();
        return true;
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to open dispute.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reservationId, refresh]
  );

  const whatsappShareUrl =
    pass && reservation
      ? `https://wa.me/?text=${encodeURIComponent(
          [
            `FoodLoop Delegated Pickup Pass`,
            `Listing: ${reservation.donationTitle} (${reservation.requestedQuantity} ${reservation.quantityUnit})`,
            `Donor: ${reservation.donorDisplayName}`,
            reservation.pickupLocation.exactAddress
              ? `Pickup Address: ${reservation.pickupLocation.exactAddress}, ${reservation.pickupLocation.city}`
              : `Area: ${reservation.pickupLocation.areaPublicLabel}, ${reservation.pickupLocation.city}`,
            `6-Digit Pickup PIN: ${pass.fallbackPin}`,
            `QR Code Token: ${pass.qrToken}`,
            `Expires: ${new Date(pass.expiresAt).toLocaleString()}`,
          ].join("\n")
        )}`
      : null;

  return {
    reservation,
    pass,
    loading,
    busy,
    error,
    notice,
    whatsappShareUrl,
    refresh,
    issuePass,
    confirmDonorHandover,
    confirmRecipientReceipt,
    openDispute,
  };
}
