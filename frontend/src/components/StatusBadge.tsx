import { CheckCircle2 } from "lucide-react";
import type { ListingStatus, ReservationStatus } from "../lib/api";

type AnyStatus = ListingStatus | ReservationStatus;

const styles: Record<AnyStatus, string> = {
  AVAILABLE: "bg-fl-avail text-white",
  RESERVED: "bg-fl-res text-white",
  COLLECTED: "bg-fl-forest text-fl-cream",
  EXPIRED: "bg-fl-soon text-fl-ink",
  CANCELLED: "bg-fl-peach text-fl-ink",
};

export function StatusBadge({ status }: { status: AnyStatus }) {
  return (
    <span className={`fl-chip ${styles[status]}`}>
      {status === "COLLECTED" && <CheckCircle2 className="w-3.5 h-3.5" />}
      {status}
    </span>
  );
}
