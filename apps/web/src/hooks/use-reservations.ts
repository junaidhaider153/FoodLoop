"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient, ApiError, type ReservationDetailDto } from "@/lib/api-client";

export function useReservations(initialStatus = "") {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [items, setItems] = useState<ReservationDetailDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Retain one Idempotency-Key per pending attempt signature so retries after network drops stay idempotent
  const pendingKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listReservations({
        status: statusFilter || undefined,
        pageSize: 50,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load reservations."
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = useCallback(
    async (id: string, fn: () => Promise<ReservationDetailDto>, successMsg: string) => {
      setBusyId(id);
      setError(null);
      setNotice(null);
      try {
        await fn();
        setNotice(successMsg);
        await load();
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Action failed.");
      } finally {
        setBusyId(null);
      }
    },
    [load]
  );

  const accept = useCallback(
    (id: string) =>
      runAction(id, () => apiClient.acceptReservation(id), "Reservation accepted."),
    [runAction]
  );

  const decline = useCallback(
    (id: string, reason?: string) =>
      runAction(
        id,
        () => apiClient.declineReservation(id, reason),
        "Reservation declined and stock returned."
      ),
    [runAction]
  );

  const markReady = useCallback(
    (id: string) =>
      runAction(
        id,
        () => apiClient.markReservationReady(id),
        "Reservation marked READY_FOR_PICKUP."
      ),
    [runAction]
  );

  const cancel = useCallback(
    (id: string, reason?: string) =>
      runAction(
        id,
        () => apiClient.cancelReservation(id, reason),
        "Reservation cancelled and stock returned."
      ),
    [runAction]
  );

  const createReservation = useCallback(
    async (input: {
      donationId: string;
      requestedQuantity: number;
      collectorName?: string;
      collectorPhone?: string;
    }): Promise<ReservationDetailDto | null> => {
      setBusyId("create");
      setError(null);
      setNotice(null);
      const signature = JSON.stringify(input);
      if (!pendingKeyRef.current || pendingKeyRef.current.signature !== signature) {
        pendingKeyRef.current = { signature, key: crypto.randomUUID() };
      }

      try {
        const created = await apiClient.createReservation(
          input.donationId,
          pendingKeyRef.current.key,
          {
            requestedQuantity: input.requestedQuantity,
            collectorName: input.collectorName || undefined,
            collectorPhone: input.collectorPhone || undefined,
          }
        );
        pendingKeyRef.current = null;
        setNotice(`Reservation created (${created.status}).`);
        await load();
        return created;
      } catch (err) {
        if (err instanceof ApiError && err.status !== 503) {
          // Clear key on deterministic business rejection (409/422/400/403); keep key on 503/network retries
          pendingKeyRef.current = null;
        }
        setError(
          err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to create reservation."
        );
        return null;
      } finally {
        setBusyId(null);
      }
    },
    [load]
  );

  return {
    statusFilter,
    setStatusFilter,
    items,
    total,
    loading,
    busyId,
    error,
    notice,
    reload: load,
    accept,
    decline,
    markReady,
    cancel,
    createReservation,
  };
}
