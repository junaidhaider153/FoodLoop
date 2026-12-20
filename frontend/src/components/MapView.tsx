import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMapEvents } from "react-leaflet";
import { Link } from "react-router-dom";
import type { Listing } from "../lib/api";

const FAISALABAD_CENTER: [number, number] = [31.4504, 73.135];

function makePinIcon(color: string, label?: string) {
  return L.divIcon({
    className: "",
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${color};color:#fff;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${label ?? ""}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

const listingIcon = makePinIcon("#059669", "F");
const userIcon = makePinIcon("#2563eb", "You");

function ClickPicker({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(
        Math.round(e.latlng.lat * 10000) / 10000,
        Math.round(e.latlng.lng * 10000) / 10000
      );
    },
  });
  return null;
}

export function MapView({
  listings = [],
  userLat,
  userLng,
  pickerValue,
  onPickLocation,
  heightClass = "h-[420px]",
}: {
  listings?: Listing[];
  userLat?: number | null;
  userLng?: number | null;
  pickerValue?: { lat: number; lng: number } | null;
  onPickLocation?: (lat: number, lng: number) => void;
  heightClass?: string;
}) {
  const center: [number, number] =
    pickerValue
      ? [pickerValue.lat, pickerValue.lng]
      : userLat && userLng
        ? [userLat, userLng]
        : FAISALABAD_CENTER;

  return (
    <div
      className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm`}
    >
      <MapContainer center={center} zoom={12} className="w-full h-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {onPickLocation && <ClickPicker onPick={onPickLocation} />}

        {pickerValue && (
          <Marker
            position={[pickerValue.lat, pickerValue.lng]}
            icon={listingIcon}
          >
            <Popup>Selected location</Popup>
          </Marker>
        )}

        {userLat && userLng && !pickerValue && (
          <Marker position={[userLat, userLng]} icon={userIcon}>
            <Popup>Your location</Popup>
          </Marker>
        )}

        {listings
          .filter((l) => l.lat !== null && l.lng !== null)
          .map((l) => (
            <Marker key={l.id} position={[l.lat!, l.lng!]} icon={listingIcon}>
              <Popup>
                <div className="space-y-1 min-w-[160px]">
                  <div className="font-bold text-slate-900 text-sm">
                    {l.title}
                  </div>
                  <div className="text-xs text-slate-600">
                    {l.quantityAvailable} {l.unit} • {l.donor?.name}
                  </div>
                  <Link
                    to={`/ngo/listings/${l.id}`}
                    className="inline-block mt-1 text-xs font-semibold text-emerald-600 hover:underline"
                  >
                    View &amp; Reserve →
                  </Link>
                </div>
              </Popup>
            </Marker>
          ))}
      </MapContainer>
    </div>
  );
}
