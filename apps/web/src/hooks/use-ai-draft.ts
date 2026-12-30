"use client";

import { useCallback, useEffect, useState } from "react";
import type { AiFeatureStatus, ExtractedListingDraftResponse } from "@foodloop/contracts";
import { apiClient, ApiError } from "@/lib/api-client";

export function useAiDraft() {
  const [status, setStatus] = useState<AiFeatureStatus | null>(null);
  const [rawText, setRawText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractedListingDraftResponse | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getAiStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        if (active) setStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const extract = useCallback(async (): Promise<ExtractedListingDraftResponse | null> => {
    if (rawText.trim().length < 3) {
      setError("Enter a short surplus note in Urdu, Roman Urdu, or English.");
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const extracted = await apiClient.extractListingDraft({
        rawText: rawText.trim(),
        localeHint: "auto",
      });
      setResult(extracted);
      return extracted;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.code}: ${err.message}`
          : "Draft extractor unavailable. Fill the form manually."
      );
      return null;
    } finally {
      setBusy(false);
    }
  }, [rawText]);

  const clearResult = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  return {
    status,
    rawText,
    setRawText,
    busy,
    error,
    result,
    extract,
    clearResult,
  };
}
