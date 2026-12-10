import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  circleBounds,
  handlePosition,
  pinchRadius,
  radiusFromHandle,
  touchDistance,
} from '../utils/mapRadius';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap-Mitwirkende</a>';
const FIT_PADDING = [24, 24];

const touchPoint = (t) => ({ x: t.clientX, y: t.clientY });

// Moves circle, centre dot and handle to the place and radius; `fit` zooms the map to the
// circle, `keepHandle` leaves a dragged handle under the finger. Without a place: nothing.
function drawCircle(map, layers, { centre, radiusKm }, { fit, keepHandle }) {
  if (!map || !layers) return;
  if (!centre) {
    for (const layer of Object.values(layers)) layer.remove();
    return;
  }
  const at = [centre.lat, centre.lon];
  layers.circle
    .setLatLng(at)
    .setRadius(radiusKm * 1000)
    .addTo(map);
  layers.dot.setLatLng(at).addTo(map);
  if (fit) map.fitBounds(circleBounds(centre.lat, centre.lon, radiusKm), { padding: FIT_PADDING });
  if (keepHandle) return;
  const handle = handlePosition(centre.lat, centre.lon, radiusKm, map.getZoom());
  layers.handle.setLatLng([handle.lat, handle.lon]).addTo(map);
}

/**
 * The OpenStreetMap map of the pop-up "Wo bist du?" (only there, PlacePicker `withMap`;
 * loaded as its own chunk by PlaceMapLazy). Leaflet without a React wrapper.
 * `centre` ({ lat, lon } of the chosen place or null) and `radiusKm` come from the picker;
 * the map only reports: a tap -> `onPick(lat, lon)` (the picker snaps it to the nearest place
 * of the list), the handle on the circle's edge or two fingers -> `onRadiusChange(km)`.
 * One finger moves the map; zoom is on the +/- buttons (Leaflet's own two-finger zoom is off,
 * two fingers change the radius instead). After a change the map zooms to the circle.
 * The pure maths is in utils/mapRadius.js. `startView`: { lat, lon, zoom } without a place.
 */
export default function PlaceMap({ centre, radiusKm, onPick, onRadiusChange, startView }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef(null);
  // A gesture on the circle is running ('handle' | 'pinch' | null): the map keeps still.
  const gestureRef = useRef(null);
  const latest = useRef({ centre, radiusKm, onPick, onRadiusChange });
  useEffect(() => {
    latest.current = { centre, radiusKm, onPick, onRadiusChange };
  });

  // Puts circle and handle where `centre` / `radiusKm` say; `fit` also zooms to the circle.
  const sync = (fit) =>
    drawCircle(mapRef.current, layersRef.current, latest.current, {
      fit,
      keepHandle: gestureRef.current === 'handle',
    });

  useEffect(() => {
    const box = boxRef.current;
    const view = startView ?? { lat: 47.6, lon: 13.3, zoom: 6 };
    const map = L.map(box, {
      touchZoom: false,
      doubleClickZoom: false,
      scrollWheelZoom: false,
      boxZoom: false,
      zoomControl: false,
      attributionControl: false,
    }).setView([view.lat, view.lon], view.zoom);
    L.control.zoom({ zoomInTitle: 'Hineinzoomen', zoomOutTitle: 'Herauszoomen' }).addTo(map);
    L.control.attribution({ prefix: false }).addTo(map);
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(map);

    const circle = L.circle([view.lat, view.lon], {
      radius: 0,
      interactive: false,
      className: 'place-map-circle',
    });
    const dot = L.circleMarker([view.lat, view.lon], {
      radius: 6,
      interactive: false,
      className: 'place-map-dot',
    });
    const handle = L.marker([view.lat, view.lon], {
      draggable: true,
      keyboard: false,
      title: 'Umkreis ändern: am Kreisrand ziehen',
      icon: L.divIcon({ className: 'place-map-handle', iconSize: [28, 28] }),
    });
    handle.on('dragstart', () => {
      gestureRef.current = 'handle';
    });
    handle.on('drag', (e) => {
      const c = latest.current.centre;
      if (!c) return;
      const { lat, lng } = e.target.getLatLng();
      const km = radiusFromHandle(c, lat, lng);
      circle.setRadius(km * 1000);
      if (km !== latest.current.radiusKm) latest.current.onRadiusChange(km);
    });
    handle.on('dragend', () => {
      gestureRef.current = null;
      sync(true);
    });
    layersRef.current = { circle, dot, handle };

    map.on('click', (e) => latest.current.onPick(e.latlng.lat, e.latlng.lng));

    // Two fingers change the radius: the circle grows / shrinks with the finger distance.
    let pinch = null;
    const onTouchStart = (e) => {
      if (e.touches.length !== 2 || !latest.current.centre) return;
      gestureRef.current = 'pinch';
      pinch = {
        km: latest.current.radiusKm,
        distance: touchDistance(touchPoint(e.touches[0]), touchPoint(e.touches[1])),
      };
    };
    const onTouchMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const distance = touchDistance(touchPoint(e.touches[0]), touchPoint(e.touches[1]));
      const km = pinchRadius(pinch.km, pinch.distance, distance);
      if (km !== latest.current.radiusKm) latest.current.onRadiusChange(km);
    };
    const onTouchEnd = (e) => {
      if (!pinch || e.touches.length >= 2) return;
      pinch = null;
      gestureRef.current = null;
      sync(true);
    };
    box.addEventListener('touchstart', onTouchStart, { passive: true });
    box.addEventListener('touchmove', onTouchMove, { passive: false });
    box.addEventListener('touchend', onTouchEnd);
    box.addEventListener('touchcancel', onTouchEnd);

    // The pop-up can change size (phone rotation, keyboard): Leaflet must re-measure.
    const resize =
      typeof ResizeObserver === 'function' ? new ResizeObserver(() => map.invalidateSize()) : null;
    resize?.observe(box);

    mapRef.current = map;
    sync(true);
    return () => {
      resize?.disconnect();
      box.removeEventListener('touchstart', onTouchStart);
      box.removeEventListener('touchmove', onTouchMove);
      box.removeEventListener('touchend', onTouchEnd);
      box.removeEventListener('touchcancel', onTouchEnd);
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
    // The map is built once; later changes arrive through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lat = centre?.lat ?? null;
  const lon = centre?.lon ?? null;
  // A new place or another radius from the slider: move the circle and zoom to it. During a
  // gesture only the circle follows (the map must not move under the finger).
  useEffect(() => {
    sync(!gestureRef.current);
  }, [lat, lon, radiusKm]);

  return (
    <div
      ref={boxRef}
      className="place-map"
      data-testid="place-map"
      role="application"
      aria-label="Karte: Tippe auf einen Ort, um ihn zu wählen. Ziehe am Kreisrand oder mit zwei Fingern, um den Umkreis zu ändern."
    />
  );
}
