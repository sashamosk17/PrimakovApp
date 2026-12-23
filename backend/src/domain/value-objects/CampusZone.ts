/** Помета отметки в пансионе (BE-137). UNKNOWN — координат нет или зона кампуса не настроена. */
export type CampusPresence = "ON_CAMPUS" | "OFF_CAMPUS" | "UNKNOWN";

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/** Круг: центр кампуса и радиус. */
export interface CampusZone extends GeoPoint {
  radiusMeters: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Расстояние по поверхности Земли (формула гаверсинусов). */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const halfLatitude = toRadians(b.latitude - a.latitude) / 2;
  const halfLongitude = toRadians(b.longitude - a.longitude) / 2;
  const h =
    Math.sin(halfLatitude) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(halfLongitude) ** 2;
  // min: из-за округления h у противоположных точек бывает чуть больше 1
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** Координаты присылает телефон, их можно подделать: помета — подсказка персоналу, а не доказательство. */
export function campusPresence(
  point: { latitude?: number | null; longitude?: number | null },
  zone: CampusZone | undefined
): CampusPresence {
  const { latitude, longitude } = point;
  if (!zone || latitude == null || longitude == null) return "UNKNOWN";
  return distanceMeters({ latitude, longitude }, zone) <= zone.radiusMeters ? "ON_CAMPUS" : "OFF_CAMPUS";
}
