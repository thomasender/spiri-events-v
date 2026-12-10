import { createContext, useContext, useEffect, useMemo } from 'react';
import {
  DEFAULT_REGION_ID,
  STATIC_REGIONS,
  filterDirectoryForRegion,
  filterEventsForRegion,
  getAllDistricts,
  getBezirke,
  getRegionBySlug,
  isPopulated,
  regionInstagramAccount,
  resolveRegionId,
} from '../utils/regions';
import {
  aboutPathFor,
  activeRegions,
  namedRegionOf,
  regionCanonicalPath,
  regionPath,
} from '../utils/regionRouting';
import { filterEventsByRadius, storedEventPosition } from '../utils/placeSearch';
import { filterOnlineEventsForRegions } from '../utils/onlineEventEligibility';

const noop = () => {};

// Used when no RegionProvider is mounted (component tests, isolated renders):
// the static register with Vorarlberg, i.e. exactly today's behaviour.
export const DEFAULT_REGION_CONTEXT = Object.freeze({
  region: getRegionBySlug(DEFAULT_REGION_ID),
  regionId: DEFAULT_REGION_ID,
  regions: activeRegions(STATIC_REGIONS),
  allRegions: STATIC_REGIONS.filter(isPopulated),
  isNational: false,
  combinedView: null,
  combinedRegions: [],
  combinedViews: [],
  comingSoon: false,
  neutralHeader: false,
  regionChooserOpen: false,
  regionChooserPending: false,
  loading: false,
  setRegion: noop,
  rememberRegion: noop,
  forgetRegion: noop,
  setEventRegion: noop,
  placeSelection: null,
  setPlaceSelection: noop,
  radiusFilter: null,
});

export const RegionContext = createContext(DEFAULT_REGION_CONTEXT);

/**
 * Current region: `region`, `regionId`, `isNational` (combined view),
 * `regions` (active only), `allRegions`, `setRegion(slug)` (navigates).
 */
export function useRegion() {
  return useContext(RegionContext);
}

/**
 * Event pages: uses the event's region as context (back link, header) while the
 * page is open. The URL stays `/event/<slug>`.
 */
export function useEventRegionContext(event) {
  usePageRegionContext(event ? resolveRegionId(event) : null);
}

/**
 * A page without a region in its address that still belongs to one (event pages, the
 * moderator invitation `/einladung`): header and texts follow `regionId` while it is open.
 */
export function usePageRegionContext(regionId) {
  const { setEventRegion } = useRegion();
  useEffect(() => {
    if (!regionId) return undefined;
    setEventRegion(regionId);
    return () => setEventRegion(null);
  }, [regionId, setEventRegion]);
}

/**
 * Canonical path of a region page (`/`, `/verzeichnis`) for the current
 * region. Unchanged addresses while Vorarlberg is the only active region.
 */
export function useRegionCanonicalPath(path = '/') {
  const { regionId, allRegions, combinedView } = useRegion();
  if (combinedView) return regionPath(combinedView.slug, path);
  return regionCanonicalPath(regionId, path, allRegions);
}

/**
 * Public event lists: events of the current region plus online events; in the
 * combined view all events of active regions. Events of inactive regions never
 * pass, except within the "Wo bist du?" radius (events with a position). `{ allActive: true }` skips the region restriction (favourites) but
 * keeps the inactive-region rule. Online events with `onlineRegionIds` show
 * only in those regions (src/utils/onlineEventEligibility.js). `{ ignoreRadius: true }` drops
 * the "Wo bist du?" radius and shows the whole current region (a Bezirk / Landkreis picked in
 * the calendar filter overrides the radius, Trello RAjDENly).
 */
export function useRegionEvents(events, { allActive = false, ignoreRadius = false } = {}) {
  const { regionId, regions, combinedRegions, isNational, radiusFilter } = useRegion();
  // Combined view: the regions it covers; favourites (`allActive`): every active region.
  const scope = isNational && !allActive ? combinedRegions : regions;
  const activeKey = scope.map((r) => r.id).join(',');
  // "Wo bist du?": everything within the chosen radius, whatever region it lies in.
  const radius = allActive || ignoreRadius ? null : radiusFilter;
  const { lat, lon, km } = radius ?? {};
  return useMemo(() => {
    const activeIds = activeKey ? activeKey.split(',') : [];
    const inActive = filterEventsForRegion(events, {
      regionId,
      isNational: isNational || allActive || Boolean(radius),
      activeRegionIds: activeIds,
    });
    // Within a radius an approved event with a position shows even when its region is not
    // open yet (Trello y5rU56bn); online and position-less events keep the region rule.
    const kept = new Set(inActive);
    const inRegions = radius
      ? (Array.isArray(events) ? events : []).filter(
          (event) => kept.has(event) || (!event.isOnline && storedEventPosition(event))
        )
      : inActive;
    // Online events only where their organiser is listed (`onlineRegionIds`,
    // set by the server with two or more active regions). Favourites ignore it.
    const anchored = allActive
      ? inRegions
      : filterOnlineEventsForRegions(inRegions, isNational ? activeIds : [regionId]);
    return radius ? filterEventsByRadius(anchored, { lat, lon, km, regionId }) : anchored;
    // `radius` is read through lat / lon / km.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, regionId, isNational, allActive, activeKey, lat, lon, km]);
}

/** Directory profiles listed in the current region (combined view: any active region). */
export function useRegionDirectoryEntries(entries) {
  const { regionId, regions, combinedRegions, isNational } = useRegion();
  const activeKey = (isNational ? combinedRegions : regions).map((r) => r.id).join(',');
  return useMemo(
    () =>
      filterDirectoryForRegion(entries, {
        regionId,
        isNational,
        activeRegionIds: activeKey ? activeKey.split(',') : [],
      }),
    [entries, regionId, isNational, activeKey]
  );
}

/** Bezirke / Landkreise of the current region (combined view: those of all active regions). */
export function useRegionBezirke() {
  const { regionId, combinedRegions, allRegions, isNational } = useRegion();
  return useMemo(
    () => (isNational ? getAllDistricts(combinedRegions) : getBezirke(regionId, allRegions)),
    [isNational, regionId, combinedRegions, allRegions]
  );
}

/**
 * Instagram name ("@name") of a region for display, or null (then the wording
 * names no account). `regionId` is the event's region (event wizard); without
 * it the current region of the page counts, none in a combined view.
 */
export function useRegionInstagramAccount(regionId) {
  const context = useRegion();
  const { allRegions, isNational } = context;
  // Without an event region: the region the page names (never the Vorarlberg fallback).
  const target = regionId
    ? allRegions.find((r) => r.id === regionId)
    : isNational
      ? null
      : namedRegionOf(context);
  return regionInstagramAccount(target ?? (regionId ? { id: regionId } : null));
}

/**
 * Address of "Über uns" (aboutPathFor) for the region the page names, so pages with a neutral
 * header lead to the visitor's region instead of the Vorarlberg fallback (bUcG9rBf).
 */
export function useAboutPath() {
  const { regionId, namedRegion, allRegions, pageSlug } = useRegion();
  return aboutPathFor({ pageSlug, regionId: namedRegion?.id ?? regionId, regions: allRegions });
}
