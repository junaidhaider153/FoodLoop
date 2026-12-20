import { motion } from "framer-motion";
import { MapPin, Package, Store } from "lucide-react";
import { Link } from "react-router-dom";
import type { Listing } from "../lib/api";
import { capitalize } from "../lib/format";
import { Countdown } from "./Countdown";
import { StatusBadge } from "./StatusBadge";

export function ListingCard({
  listing,
  to,
  onExpire,
  footer,
}: {
  listing: Listing;
  to: string;
  onExpire?: () => void;
  footer?: React.ReactNode;
}) {
  const pct =
    listing.quantityTotal > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((listing.quantityAvailable / listing.quantityTotal) * 100)
          )
        )
      : 0;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.22 }}
      className="fl-card p-5 flex flex-col justify-between gap-4"
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={listing.status} />
            <span className="fl-chip bg-[var(--surface-sage)] text-[var(--text-main)]">
              {capitalize(listing.category)}
            </span>
          </div>
          <Countdown deadline={listing.deadline} onExpire={onExpire} />
        </div>

        <Link to={to} className="block group">
          <h3 className="fl-heading text-[30px] leading-[0.98] text-[var(--text-main)] group-hover:text-fl-forest dark:group-hover:text-fl-gold transition-colors line-clamp-2">
            {listing.title}
          </h3>
          {listing.description && (
            <p className="mt-1.5 text-sm text-[var(--text-muted)] line-clamp-2 font-medium">
              {listing.description}
            </p>
          )}
        </Link>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1 text-[var(--text-main)] font-extrabold">
              <Package className="w-3.5 h-3.5 text-fl-forest dark:text-fl-gold" />
              {listing.quantityAvailable} / {listing.quantityTotal}{" "}
              {listing.unit}
            </span>
            {listing.donor && (
              <span className="inline-flex items-center gap-1">
                <Store className="w-3.5 h-3.5" />
                {listing.donor.name}
              </span>
            )}
            {listing.distanceKm !== undefined && listing.distanceKm !== null && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {listing.distanceKm} km away
              </span>
            )}
          </div>
          <div className="fl-bar">
            <i className="fl-bar-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {listing.allergens.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {listing.allergens.map((a) => (
              <span
                key={a}
                className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-fl-gold text-fl-ink border-2 border-fl-ink"
              >
                Allergen: {a}
              </span>
            ))}
          </div>
        )}
      </div>

      {footer ? (
        <div className="pt-3 border-t-2 border-[var(--border-ink)]/20">
          {footer}
        </div>
      ) : (
        <Link to={to} className="fl-btn fl-btn-sm w-full">
          View details
        </Link>
      )}
    </motion.div>
  );
}
