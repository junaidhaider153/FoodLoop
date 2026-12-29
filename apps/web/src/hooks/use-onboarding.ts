"use client";

import { useCallback, useEffect, useState } from "react";
import type { DocumentType, OrganizationType } from "@foodloop/contracts";
import { apiClient, ApiError, type OrganizationDetailDto } from "@/lib/api-client";

export interface OnboardingFormValues {
  type: OrganizationType;
  legalName: string;
  displayName: string;
  pfaLicenseNumber: string;
  pccRegistrationNumber: string;
  secondaryRegistrationNo: string;
  contactPhone: string;
  contactEmail: string;
  city: string;
  areaPublicLabel: string;
  exactAddress: string;
  pickupInstructions: string;
  lat: string;
  lng: string;
}

const DEFAULT_FORM: OnboardingFormValues = {
  type: "FOOD_DONOR",
  legalName: "",
  displayName: "",
  pfaLicenseNumber: "",
  pccRegistrationNumber: "",
  secondaryRegistrationNo: "",
  contactPhone: "",
  contactEmail: "",
  city: "Lahore",
  areaPublicLabel: "",
  exactAddress: "",
  pickupInstructions: "",
  lat: "31.5204",
  lng: "74.3587",
};

export function useOnboarding() {
  const [organization, setOrganization] = useState<OrganizationDetailDto | null>(null);
  const [form, setForm] = useState<OnboardingFormValues>(DEFAULT_FORM);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiClient.getMyOrganizations();
      const first = list[0] ?? null;
      setOrganization(first);
      if (first) {
        setForm({
          type: first.type,
          legalName: first.legalName ?? "",
          displayName: first.displayName,
          pfaLicenseNumber: first.pfaLicenseNumber ?? "",
          pccRegistrationNumber: first.pccRegistrationNumber ?? "",
          secondaryRegistrationNo: first.secondaryRegistrationNo ?? "",
          contactPhone: first.contactPhone ?? "",
          contactEmail: first.contactEmail ?? "",
          city: first.primaryLocation?.city ?? "Lahore",
          areaPublicLabel: first.primaryLocation?.areaPublicLabel ?? "",
          exactAddress: first.primaryLocation?.exactAddress ?? "",
          pickupInstructions: first.primaryLocation?.pickupInstructions ?? "",
          lat:
            first.primaryLocation?.lat !== undefined ? String(first.primaryLocation.lat) : "31.5204",
          lng:
            first.primaryLocation?.lng !== undefined ? String(first.primaryLocation.lng) : "74.3587",
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load organization.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateField = useCallback(
    <K extends keyof OnboardingFormValues>(key: K, value: OnboardingFormValues[K]) => {
      setForm((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const useCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError("Browser geolocation is not supported on this device.");
      return;
    }
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setNotice("Coordinates captured from device GPS.");
      },
      () => {
        setError("Unable to read location; please enter coordinates manually.");
      }
    );
  }, []);

  const saveOrganization = useCallback(async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const latNum = Number(form.lat);
      const lngNum = Number(form.lng);
      if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
        throw new Error("Latitude and longitude must be valid numbers.");
      }

      if (!organization) {
        const created = await apiClient.createOrganization({
          type: form.type,
          legalName: form.legalName,
          displayName: form.displayName,
          pfaLicenseNumber: form.pfaLicenseNumber || undefined,
          pccRegistrationNumber: form.pccRegistrationNumber || undefined,
          secondaryRegistrationNo: form.secondaryRegistrationNo || undefined,
          contactPhone: form.contactPhone,
          contactEmail: form.contactEmail,
          primaryLocation: {
            city: form.city,
            areaPublicLabel: form.areaPublicLabel,
            exactAddress: form.exactAddress,
            pickupInstructions: form.pickupInstructions || undefined,
            lat: latNum,
            lng: lngNum,
          },
        });
        setOrganization(created);
        setNotice("Organization profile created. Upload required documents to submit for verification.");
      } else {
        const canEditIdentity = ["PENDING_SUBMISSION", "REJECTED"].includes(
          organization.verificationStatus
        );
        const updated = await apiClient.updateOrganization(organization.id, {
          ...(canEditIdentity
            ? {
                legalName: form.legalName,
                pfaLicenseNumber: form.pfaLicenseNumber || null,
                pccRegistrationNumber: form.pccRegistrationNumber || null,
                secondaryRegistrationNo: form.secondaryRegistrationNo || null,
              }
            : {}),
          displayName: form.displayName,
          contactPhone: form.contactPhone,
          contactEmail: form.contactEmail,
          primaryLocation: {
            city: form.city,
            areaPublicLabel: form.areaPublicLabel,
            exactAddress: form.exactAddress,
            pickupInstructions: form.pickupInstructions || null,
            lat: latNum,
            lng: lngNum,
          },
        });
        setOrganization(updated);
        setNotice("Organization details saved.");
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.code}: ${err.message}`
          : err instanceof Error
            ? err.message
            : "Failed to save organization."
      );
    } finally {
      setBusy(false);
    }
  }, [form, organization]);

  const uploadDocument = useCallback(
    async (file: File, docType: DocumentType) => {
      if (!organization) return;
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await apiClient.uploadVerificationDocument(organization.id, { file, docType });
        await load();
        setNotice(`Uploaded ${docType} document.`);
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Upload failed.");
      } finally {
        setBusy(false);
      }
    },
    [organization, load]
  );

  const submitForReview = useCallback(async () => {
    if (!organization) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.submitOrganizationVerification(organization.id);
      await load();
      setNotice(`Application submitted (${res.verificationStatus}).`);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Submission failed.");
    } finally {
      setBusy(false);
    }
  }, [organization, load]);

  return {
    organization,
    form,
    loading,
    busy,
    error,
    notice,
    updateField,
    useCurrentLocation,
    saveOrganization,
    uploadDocument,
    submitForReview,
  };
}
