import { MAX_RADIUS_KM, MIN_RADIUS_KM } from './placeSelection.js';
import { haversineKm } from './placeSearch.js';

// The map in the pop-up "Wo bist du?" (PlaceMap.jsx): pure maths between the circle on the
// map and the radius in km, shared by the slider, the handle on the circle's edge and the
// two-finger gesture. Free of MapLibre / React so it can be tested without a browser.
// `zoom` here is the classic web map zoom of 256 px tiles; MapLibre's zoom (512 px tiles) is
// one less (MAPLIBRE_ZOOM_OFFSET), PlaceMap converts.

// Web Mercator: metres per pixel at the equator on zoom 0, 256 px tiles.
const EQUATOR_METRES_PER_PIXEL = 40075016.686 / 256;
const KM_PER_DEGREE_LAT = 111.32;
// The map never zooms in closer than a circle of this size (0 km = "only this place").
export const MIN_VIEW_KM = 2;
// The handle keeps at least this many pixels from the centre, so it can still be grabbed at 0 km.
export const MIN_HANDLE_PX = 28;

/** Any number of km as a radius of the slider: a whole number between 0 and 50. */
export function clampDragKm(km) {
  const value = Number(km);
  if (!Number.isFinite(value)) return MIN_RADIUS_KM;
  return Math.min(MAX_RADIUS_KM, Math.max(MIN_RADIUS_KM, Math.round(value)));
}

/** Metres one screen pixel covers at latitude `lat` and zoom `zoom`. */
export function metresPerPixel(lat, zoom) {
  return (EQUATOR_METRES_PER_PIXEL * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/** Screen pixels `px` in km at latitude `lat` and zoom `zoom` (not clamped). */
export function pixelsToKm(px, lat, zoom) {
  return (px * metresPerPixel(lat, zoom)) / 1000;
}

/** Distance in pixels between two touch points `{ x, y }` (clientX / clientY). */
export function touchDistance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Two fingers: the radius grows and shrinks with the distance between the fingers. Starting
 * from 0 km the gesture works as if it started at 1 km, so spreading the fingers still helps.
 */
export function pinchRadius(startKm, startDistance, currentDistance) {
  if (!(startDistance > 0) || !(currentDistance > 0)) return clampDragKm(startKm);
  const base = Math.max(Number(startKm) || 0, 1);
  return clampDragKm((base * currentDistance) / startDistance);
}

/**
 * Where the handle sits: the point on the circle's edge due east of the centre. With `zoom`
 * it stays at least MIN_HANDLE_PX away from the centre (a small circle, 0 km).
 */
export function handlePosition(lat, lon, km, zoom = null) {
  const minKm = zoom == null ? 0 : pixelsToKm(MIN_HANDLE_PX, lat, zoom);
  const kmPerDegreeLon = KM_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  return { lat, lon: lon + Math.max(Number(km) || 0, minKm) / kmPerDegreeLon };
}

/** The radius a dragged handle at `(lat, lon)` stands for (distance to the centre). */
export function radiusFromHandle(centre, lat, lon) {
  return clampDragKm(haversineKm(centre.lat, centre.lon, lat, lon));
}

/**
 * South-west and north-east corner `[[s, w], [n, e]]` of the square around the circle, for
 * the map's fitBounds. A tiny circle still shows some surroundings (MIN_VIEW_KM).
 */
export function circleBounds(lat, lon, km) {
  const r = Math.max(Number(km) || 0, MIN_VIEW_KM);
  const dLat = r / KM_PER_DEGREE_LAT;
  const dLon = r / (KM_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180));
  return [
    [lat - dLat, lon - dLon],
    [lat + dLat, lon + dLon],
  ];
}

/** MapLibre's zoom + this = the zoom of 256 px tiles used by this file. */
export const MAPLIBRE_ZOOM_OFFSET = 1;

/**
 * The circle of `km` around (`lat`, `lon`) as a closed GeoJSON ring of `[lon, lat]` points
 * (`steps` + 1 points, the last equal to the first), drawn by the map as a polygon.
 */
export function circlePolygon(lat, lon, km, steps = 64) {
  const r = Math.max(Number(km) || 0, 0);
  const kmPerDegreeLon = KM_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  const ring = [];
  for (let i = 0; i < steps; i += 1) {
    const angle = (2 * Math.PI * i) / steps;
    ring.push([
      lon + (r * Math.cos(angle)) / kmPerDegreeLon,
      lat + (r * Math.sin(angle)) / KM_PER_DEGREE_LAT,
    ]);
  }
  ring.push(ring[0]);
  return ring;
}

/** First view of the map before a place is chosen: the country of the domain (placeExamples). */
export const COUNTRY_VIEWS = Object.freeze({
  AT: Object.freeze({ lat: 47.6, lon: 13.3, zoom: 6 }),
  DE: Object.freeze({ lat: 51.1, lon: 10.4, zoom: 5 }),
  CH: Object.freeze({ lat: 46.8, lon: 8.2, zoom: 6 }),
});
