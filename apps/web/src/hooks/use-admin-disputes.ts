"use client";

import { useCallback, useEffect, useState } from "react";
import { apiClient, ApiError, type AdminDisputeItemDto } from "@/lib/api-client";

export function useAdminDisputes(initialStatus = "DISPUTED") {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [items, setItems] = useState<AdminDisputeItemDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.listAdminDisputes({
        status: statusFilter,
        page: 1,
        pageSize: 50,
      });
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load disputes.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const resolve = useCallback(
    async (
      reservationId: string,
      input: { outcome: "COMPLETED" | "CANCELLED"; finalQuantity?: number; reason: string }
    ): Promise<boolean> => {
      setBusyId(reservationId);
      setError(null);
      setNotice(null);
      try {
        const res = await apiClient.resolveAdminDispute(reservationId, input);
        setNotice(
          `Dispute ${res.id} resolved as ${res.status} (collected: ${res.collectedQuantity}).`
        );
        await refresh();
        return true;
      } catch (err) {
        setError(
          err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to resolve dispute."
        );
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [refresh]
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
    refresh,
    resolve,
  };
}
