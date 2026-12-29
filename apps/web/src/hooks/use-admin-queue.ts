"use client";

import { useCallback, useEffect, useState } from "react";
import { apiClient, ApiError, type AdminOrgQueueItem } from "@/lib/api-client";

export interface AdminDecisionFormState {
  reason: string;
  nactaProscribedListChecked: boolean;
  pccQrOrPortalChecked: boolean;
  documentAuthenticityReviewed: boolean;
}

export function useAdminQueue(initialStatus = "UNDER_REVIEW") {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [items, setItems] = useState<AdminOrgQueueItem[]>([]);
  const [total, setTotal] = useState(0);
  const [disclaimer, setDisclaimer] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listAdminOrganizations({ status: statusFilter, pageSize: 50 });
      setItems(res.items);
      setTotal(res.total);
      setDisclaimer(res.verifiedBadgeDisclaimer);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load queue.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDocument = useCallback(async (docId: string) => {
    setError(null);
    try {
      const res = await apiClient.getAdminDocumentSignedUrl(docId);
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to open document.");
    }
  }, []);

  const submitDecision = useCallback(
    async (
      orgId: string,
      decision: "APPROVED" | "REJECTED" | "SUSPENDED",
      state: AdminDecisionFormState
    ) => {
      setBusyId(orgId);
      setError(null);
      setNotice(null);
      try {
        const res = await apiClient.decideAdminVerification(orgId, {
          decision,
          reason: state.reason,
          nactaProscribedListChecked: state.nactaProscribedListChecked,
          pccQrOrPortalChecked: state.pccQrOrPortalChecked,
          documentAuthenticityReviewed: state.documentAuthenticityReviewed,
        });
        setNotice(`Organization updated to ${res.verificationStatus}.`);
        await load();
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Decision failed.");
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
    disclaimer,
    loading,
    busyId,
    error,
    notice,
    reload: load,
    openDocument,
    submitDecision,
  };
}
