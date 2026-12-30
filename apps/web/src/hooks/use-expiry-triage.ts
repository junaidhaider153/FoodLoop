"use client";

import { useCallback, useEffect, useState } from "react";
import type { AiFeatureStatus, ExpiryRiskTriageResponse } from "@foodloop/contracts";
import { apiClient, ApiError, type DonationDto } from "@/lib/api-client";

export function useExpiryTriage() {
  const [aiStatus, setAiStatus] = useState<AiFeatureStatus | null>(null);
  const [activeListing, setActiveListing] = useState<DonationDto | null>(null);
  const [triage, setTriage] = useState<ExpiryRiskTriageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getAiStatus()
      .then((res) => {
        if (active) setAiStatus(res);
      })
      .catch(() => {
        if (active) setAiStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const openForListing = useCallback(async (listing: DonationDto) => {
    setActiveListing(listing);
    setTriage(null);
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.getListingExpiryTriage(listing.id);
      setTriage(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.code}: ${err.message}`
          : "Unable to load expiry-risk triage right now."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const close = useCallback(() => {
    setActiveListing(null);
    setTriage(null);
    setError(null);
  }, []);

  return {
    aiStatus,
    activeListing,
    triage,
    loading,
    error,
    openForListing,
    close,
  };
}
