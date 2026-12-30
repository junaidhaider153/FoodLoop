"use client";

import { useCallback, useEffect, useState } from "react";
import {
  apiClient,
  ApiError,
  type ImpactAnalyticsDto,
  type PfaSchedulePreviewDto,
} from "@/lib/api-client";

export interface QuarterPreset {
  id: string;
  label: string;
  from: string;
  to: string;
}

export function buildQuarterPresets(year: number): QuarterPreset[] {
  return [
    { id: `Q1-${year}`, label: `Q1 ${year} (Jan–Mar)`, from: `${year}-01-01`, to: `${year}-03-31` },
    { id: `Q2-${year}`, label: `Q2 ${year} (Apr–Jun)`, from: `${year}-04-01`, to: `${year}-06-30` },
    { id: `Q3-${year}`, label: `Q3 ${year} (Jul–Sep)`, from: `${year}-07-01`, to: `${year}-09-30` },
    { id: `Q4-${year}`, label: `Q4 ${year} (Oct–Dec)`, from: `${year}-10-01`, to: `${year}-12-31` },
  ];
}

function getCurrentQuarterRange(): { from: string; to: string; year: number } {
  const now = new Date();
  const year = now.getUTCFullYear();
  const q = Math.floor(now.getUTCMonth() / 3);
  const presets = buildQuarterPresets(year);
  const current = presets[q] ?? presets[0]!;
  return { from: current.from, to: current.to, year };
}

export function useExports(enabled = true) {
  const initial = getCurrentQuarterRange();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [presets] = useState<QuarterPreset[]>(() => buildQuarterPresets(initial.year));

  const [impact, setImpact] = useState<ImpactAnalyticsDto | null>(null);
  const [preview, setPreview] = useState<PfaSchedulePreviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      const [impactData, previewData] = await Promise.all([
        apiClient.getImpactAnalytics({ from, to }),
        apiClient.getPfaSchedulePreview({ from, to }),
      ]);
      setImpact(impactData);
      setPreview(previewData);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load report data.");
    } finally {
      setLoading(false);
    }
  }, [enabled, from, to]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyPreset = useCallback((preset: QuarterPreset) => {
    setFrom(preset.from);
    setTo(preset.to);
  }, []);

  const downloadCsv = useCallback(async () => {
    setDownloading(true);
    setError(null);
    setNotice(null);
    try {
      const { csvText, filename } = await apiClient.fetchPfaScheduleCsv({ from, to });
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(`Downloaded ${filename}`);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "CSV download failed.");
    } finally {
      setDownloading(false);
    }
  }, [from, to]);

  return {
    from,
    setFrom,
    to,
    setTo,
    presets,
    impact,
    preview,
    loading,
    downloading,
    error,
    notice,
    refresh,
    applyPreset,
    downloadCsv,
  };
}
