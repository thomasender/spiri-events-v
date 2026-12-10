import { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  MAPLIBRE_ZOOM_OFFSET,
  circleBounds,
  circlePolygon,
  handlePosition,
  pinchRadius,
  radiusFromHandle,
  touchDistance,
} from '../utils/mapRadius';

// The map: OpenStreetMap data in the "Shortbread" vector tile schema from the free VersaTiles
// server (no key; terms: versatiles.org/terms, privacy: Datenschutz section 17). The worker is
// served from our own origin, so the CSP needs no blob: worker.
const STYLE_URL = 'https://tiles.versatiles.org/assets/styles/colorful/style.json';
// The style's source already credits "© OpenStreetMap contributors"; VersaTiles is added here.
const ATTRIBUTION =
  '<a href="https://versatiles.org" target="_blank" rel="noopener noreferrer">VersaTiles</a>';
const FIT_PADDING = 24;
const SOURCE = 'place-radius';
const EMPTY = { type: 'FeatureCollection', features: [] };

setWorkerUrl(workerUrl);

const touchPoint = (t) => ({ x: t.clientX, y: t.clientY });

function cssColor(name, fallback) {
  if (typeof window === 'undefined') return fallback;
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function circleData(centre, radiusKm) {
  if (!centre) return EMPTY;
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [circlePolygon(centre.lat, centre.lon, radiusKm)] },
  };
}

function markerElement(className, title) {
  const el = document.createElement('div');
  el.className = className;
  if (title) el.title = title;
  return el;
}

/**
 * The map of the pop-up "Wo bist du?" (only there, PlacePicker `withMap`; loaded as its own
 * chunk by PlaceMapLazy). MapLibre GL with OpenStreetMap vector tiles (Shortbread, VersaTiles).
 * `centre` ({ lat, lon } of the chosen place or null) and `radiusKm` come from the picker;
 * the map only reports: a tap -> `onPick(lat, lon)` (the picker snaps it to the nearest place
 * of the list), the handle on the circle's edge or two fingers -> `onRadiusChange(km)`.
 * One finger moves the map; zoom is on the +/- buttons (the map's own two-finger zoom is off,
 * two fingers change the radius instead). After a change the map zooms to the circle.
 * The pure maths is in utils/mapRadius.js. `startView`: { lat, lon, zoom } without a place.
 */
export default function PlaceMap({ centre, radiusKm, onPick, onRadiusChange, startView }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(null);
  const [failed, setFailed] = useState(false);
  // A gesture on the circle is running ('handle' | 'pinch' | null): the map keeps still.
  const gestureRef = useRef(null);
  const latest = useRef({ centre, radiusKm, onPick, onRadiusChange });
  useEffect(() => {
    latest.current = { centre, radiusKm, onPick, onRadiusChange };
  });

  // Puts circle, dot and handle where `centre` / `radiusKm` say; `fit` also zooms to the circle.
  const sync = (fit) => {
    const map = mapRef.current;
    const markers = markersRef.current;
    if (!map || !markers) return;
    const { centre: c, radiusKm: km } = latest.current;
    map.getSource(SOURCE)?.setData(circleData(c, km));
    if (!c) {
      markers.dot.remove();
      markers.handle.remove();
      return;
    }
    markers.dot.setLngLat([c.lon, c.lat]).addTo(map);
    let zoom = map.getZoom();
    if (fit) {
      const [[s, w], [n, e]] = circleBounds(c.lat, c.lon, km);
      const camera = map.cameraForBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: FIT_PADDING }
      );
      if (camera) {
        map.easeTo({ ...camera, duration: 300 });
        zoom = camera.zoom ?? zoom;
      }
    }
    if (gestureRef.current === 'handle') return;
    const h = handlePosition(c.lat, c.lon, km, zoom + MAPLIBRE_ZOOM_OFFSET);
    markers.handle.setLngLat([h.lon, h.lat]).addTo(map);
  };

  useEffect(() => {
    const box = boxRef.current;
    const view = startView ?? { lat: 47.6, lon: 13.3, zoom: 6 };
    let map;
    try {
      map = new MapLibreMap({
        container: box,
        style: STYLE_URL,
        center: [view.lon, view.lat],
        zoom: view.zoom - MAPLIBRE_ZOOM_OFFSET,
        maxZoom: 17,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        touchZoomRotate: false,
        doubleClickZoom: false,
        scrollZoom: false,
        boxZoom: false,
        locale: {
          'NavigationControl.ZoomIn': 'Hineinzoomen',
          'NavigationControl.ZoomOut': 'Herauszoomen',
        },
      });
    } catch (error) {
      // No WebGL (old device, switched off): search, location and slider still work.
      if (typeof console !== 'undefined' && console.warn) console.warn('Place map failed:', error);
      setFailed(true);
      return undefined;
    }
    map.addControl(new NavigationControl({ showCompass: false }), 'top-left');
    map.addControl(new AttributionControl({ compact: false, customAttribution: ATTRIBUTION }));

    map.on('load', () => {
      const fill = cssColor('--accent-primary', '#c8a27a');
      const line = cssColor('--accent-primary-hover', '#a9825a');
      map.addSource(SOURCE, { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: `${SOURCE}-fill`,
        type: 'fill',
        source: SOURCE,
        paint: { 'fill-color': fill, 'fill-opacity': 0.16 },
      });
      map.addLayer({
        id: `${SOURCE}-line`,
        type: 'line',
        source: SOURCE,
        paint: { 'line-color': line, 'line-width': 2 },
      });
      sync(false);
    });

    const dot = new Marker({ element: markerElement('place-map-dot') });
    const handleEl = markerElement('place-map-handle', 'Umkreis ändern: am Kreisrand ziehen');
    // A tap on the handle is not a tap on the map (it would pick a place).
    handleEl.addEventListener('click', (e) => e.stopPropagation());
    const handle = new Marker({ element: handleEl, draggable: true });
    handle.on('dragstart', () => {
      gestureRef.current = 'handle';
    });
    handle.on('drag', () => {
      const c = latest.current.centre;
      if (!c) return;
      const { lat, lng } = handle.getLngLat();
      const km = radiusFromHandle(c, lat, lng);
      map.getSource(SOURCE)?.setData(circleData(c, km));
      if (km !== latest.current.radiusKm) latest.current.onRadiusChange(km);
    });
    handle.on('dragend', () => {
      gestureRef.current = null;
      sync(true);
    });
    markersRef.current = { dot, handle };

    map.on('click', (e) => latest.current.onPick(e.lngLat.lat, e.lngLat.lng));

    // Two fingers change the radius: the circle grows / shrinks with the finger distance.
    // Capture phase, so the map's own one-finger pan is switched off before it starts.
    let pinch = null;
    const onTouchStart = (e) => {
      if (e.touches.length !== 2 || !latest.current.centre) return;
      gestureRef.current = 'pinch';
      map.dragPan.disable();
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
      if (e.touches.length === 0) map.dragPan.enable();
      else {
        // One finger still down: pan again from the next touch on.
        const lift = () => {
          map.dragPan.enable();
          box.removeEventListener('touchend', lift, true);
        };
        box.addEventListener('touchend', lift, true);
      }
      sync(true);
    };
    box.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    box.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    box.addEventListener('touchend', onTouchEnd, true);
    box.addEventListener('touchcancel', onTouchEnd, true);

    mapRef.current = map;
    sync(true);
    return () => {
      box.removeEventListener('touchstart', onTouchStart, true);
      box.removeEventListener('touchmove', onTouchMove, true);
      box.removeEventListener('touchend', onTouchEnd, true);
      box.removeEventListener('touchcancel', onTouchEnd, true);
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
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

  if (failed) {
    return (
      <div className="place-map place-map-placeholder" data-testid="place-map">
        Die Karte kann auf diesem Gerät nicht angezeigt werden.
      </div>
    );
  }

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
