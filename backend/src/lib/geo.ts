const EARTH_RADIUS_KM = 6371;

export interface GeoBoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export function getBoundingBox(
  lat: number,
  lng: number,
  radiusKm: number
): GeoBoundingBox {
  const safeRadius = Math.max(0, radiusKm);
  const deltaLat = (safeRadius / EARTH_RADIUS_KM) * (180 / Math.PI);
  const minLat = Math.max(-90, lat - deltaLat);
  const maxLat = Math.min(90, lat + deltaLat);

  const maxAbsLat = Math.max(Math.abs(minLat), Math.abs(maxLat));
  const cosLat = Math.cos((maxAbsLat * Math.PI) / 180);

  if (maxAbsLat >= 90 || cosLat < 1e-6) {
    return { minLat, maxLat, minLng: -180, maxLng: 180 };
  }

  const deltaLng = deltaLat / cosLat;
  if (deltaLng >= 180 || lng - deltaLng < -180 || lng + deltaLng > 180) {
    return { minLat, maxLat, minLng: -180, maxLng: 180 };
  }

  return {
    minLat,
    maxLat,
    minLng: Math.max(-180, lng - deltaLng),
    maxLng: Math.min(180, lng + deltaLng),
  };
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}
