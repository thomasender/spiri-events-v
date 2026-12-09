import { DEFAULT_RADIUS_KM } from './placeSelection.js';

// Welcome pop-up of the calendar (Trello "neues Pop-Up"): pure rules, no React, no window
// access at import time. Shown only on the deintribe.* domains, only on the calendar page `/`,
// only on the first visit; thetribe.at stays unchanged.

export const ONBOARDING_SEEN_KEY = 'tribe:onboardingSeen';
// Category bubbles shown inside the sentence; the rest sits behind "X weitere".
export const FEATURED_CATEGORY_COUNT = 6;

function normalizeHost(hostname) {
  return typeof hostname === 'string'
    ? hostname
        .trim()
        .toLowerCase()
        .replace(/^www\./, '')
        .replace(/\.$/, '')
    : '';
}

/** True on deintribe.at, www.deintribe.de, ... (any top-level domain), never on thetribe.at. */
export function isWelcomeHost(hostname) {
  return /^deintribe\.[a-z]{2,}$/.test(normalizeHost(hostname));
}

/**
 * The host the pop-up rule is checked against. In the dev server only, `VITE_WELCOME_HOST`
 * (e.g. `deintribe.at`) stands in for localhost so the pop-up can be looked at locally; a
 * production build always uses the real host.
 */
export function welcomeHostname() {
  if (import.meta.env?.DEV && import.meta.env?.VITE_WELCOME_HOST) {
    return import.meta.env.VITE_WELCOME_HOST;
  }
  return typeof window !== 'undefined' ? (window.location?.hostname ?? '') : '';
}

function defaultStorage() {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

/**
 * Whether the pop-up was seen. Missing or blocked storage counts as seen: without a place to
 * remember the answer the pop-up would otherwise come back on every visit.
 */
export function readOnboardingSeen(storage) {
  try {
    const store = storage === undefined ? defaultStorage() : storage;
    if (!store) return true;
    return store.getItem(ONBOARDING_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

export function writeOnboardingSeen(storage) {
  try {
    const store = storage === undefined ? defaultStorage() : storage;
    store?.setItem(ONBOARDING_SEEN_KEY, '1');
  } catch {
    // ignore: then the pop-up is simply not remembered
  }
}

/** First visit on a deintribe domain, on the calendar page `/`. */
export function shouldShowWelcome(hostname, pathname, storage) {
  if (!isWelcomeHost(hostname)) return false;
  if (pathname !== '/') return false;
  return !readOnboardingSeen(storage);
}

/** "Events anzeigen", "Events anzeigen · 1 Kategorie", "Events anzeigen · 3 Kategorien". */
export function applyButtonLabel(selectedCount) {
  const n = Number(selectedCount) || 0;
  if (n <= 0) return 'Events anzeigen';
  return `Events anzeigen · ${n} ${n === 1 ? 'Kategorie' : 'Kategorien'}`;
}

/** "12 weitere", "12 weitere · 2 gewählt", "weniger" while the area is open. */
export function moreButtonLabel(restCount, selectedInRest, expanded) {
  if (expanded) return 'weniger';
  const base = `${restCount} weitere`;
  return selectedInRest > 0 ? `${base} · ${selectedInRest} gewählt` : base;
}

/** The first `count` categories go into the sentence, the rest behind "X weitere". */
export function splitCategories(categories, count = FEATURED_CATEGORY_COUNT) {
  const list = Array.isArray(categories) ? categories : [];
  return { featured: list.slice(0, count), rest: list.slice(count) };
}

function relativeLuminance(hex) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const raw = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(raw.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of white text on `hex`; null for a colour that cannot be read. */
export function whiteContrast(hex) {
  const l = relativeLuminance(hex);
  return l === null ? null : 1.05 / (l + 0.05);
}

/** A selected bubble keeps white text unless that falls below 4.5:1 (light colours). */
export function selectedChipNeedsDarkText(hex) {
  const ratio = whiteContrast(hex);
  return ratio !== null && ratio < 4.5;
}

/**
 * What the chosen place does to the calendar filter. `place` = { label, lat, lon, regionId,
 * bezirk, source } or null. The place's Bezirk / Landkreis becomes the Ort filter when it is one
 * of the current region's districts (with one active region this is the only effect: the radius
 * filter does not exist then). With two or more active regions the place is also remembered as
 * "Wo bist du?" with the default radius. `orte: null` / `selection: null`: leave it as it is.
 */
export function welcomePlaceFilter(
  place,
  { regionId, regionBezirke = [], activeCount = 0, radiusKm = DEFAULT_RADIUS_KM } = {}
) {
  if (!place) return { orte: null, selection: null };
  const sameRegion = !place.regionId || place.regionId === regionId;
  const orte =
    place.bezirk && sameRegion && regionBezirke.includes(place.bezirk) ? [place.bezirk] : null;
  const selection =
    activeCount >= 2
      ? {
          label: place.label,
          lat: place.lat,
          lon: place.lon,
          radiusKm,
          regionId: place.regionId ?? null,
          source: place.source ?? 'search',
        }
      : null;
  return { orte, selection };
}
