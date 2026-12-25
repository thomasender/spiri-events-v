import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useRegions } from '../hooks/useRegions';
import { RegionContext } from '../hooks/useRegion';
import { getRegionBySlug, isCombinedViewSlug, isPopulated, isRegionSlug } from '../utils/regions';
import {
  activeRadiusFilter,
  normalizeSelection,
  readPlaceSelection,
  writePlaceSelection,
} from '../utils/placeSelection';
import {
  CHOOSER_PATHS,
  REGIONS_PAGE_PATH,
  activeRegions,
  availableCombinedViews,
  combinedViewRegions,
  getCombinedView,
  isCombinedViewAvailable,
  isNeutralPagePath,
  namedRegionId,
  readLastPageSlug,
  readLastRegion,
  REGION_MODE_META_MULTI,
  REGION_MODE_META_UNKNOWN,
  readRegionModeHint,
  readRegionChooserSeen,
  regionPath,
  regionSlugFromPath,
  rememberedRegionRedirect,
  resolveCurrentRegionId,
  shouldOpenRegionChooser,
  startViewRegions,
  writeLastPageSlug,
  writeLastRegion,
  clearLastRegion,
} from '../utils/regionRouting';
import { shouldShowWelcome, welcomeHostname } from '../utils/welcomeDialog';
import { countryForHost } from '../utils/placeExamples';

/**
 * Region context for the whole app. The URL (`/tirol`, `/tirol/verzeichnis`)
 * is the source of truth; `/` and other pages without a region use the last
 * region chosen through the URL (localStorage) or Vorarlberg. Event pages lay
 * the event's region over that while they are open. The region config comes
 * from `useRegions()` (static register first, Firestore when loaded).
 */
export default function RegionProvider({ children }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { regions: registry, loading } = useRegions();
  // A region without Landkreise / Bezirke does not exist for visitors (see isPopulated).
  const allRegions = useMemo(() => registry.filter(isPopulated), [registry]);
  const [storedSlug, setStoredSlug] = useState(() => readLastRegion());
  const [eventRegionId, setEventRegionId] = useState(null);
  // "Wo bist du?": the remembered place + radius (browser; PlaceSelectionSync mirrors it to
  // the profile of signed-in users).
  const [placeSelection, setPlaceSelectionState] = useState(() => readPlaceSelection());
  // Prerendered `/` says "two or more active regions" before the region config loaded; the
  // plain index.html (staging, dev: no prerender) says "unknown".
  const [regionModeHint] = useState(() => readRegionModeHint());

  const urlSlug = regionSlugFromPath(pathname);
  const urlRegionIsActive = Boolean(
    urlSlug && isRegionSlug(urlSlug) && getRegionBySlug(urlSlug, allRegions)?.active
  );

  // Remember a region only when the visitor really opened its address.
  useEffect(() => {
    if (!urlRegionIsActive) return;
    writeLastRegion(urlSlug);
    setStoredSlug(urlSlug);
  }, [urlSlug, urlRegionIsActive]);

  // `/` and `/verzeichnis` never show Vorarlberg to a visitor whose chosen place lies in a
  // region not open yet: its coming-soon page instead (NK7os0Tf; also after e-mail confirmation / login).
  const placeRegionId = placeSelection?.regionId ?? null;
  useEffect(() => {
    const target = rememberedRegionRedirect(pathname, {
      placeRegionId,
      regions: allRegions,
      loading,
    });
    if (target) navigate(target, { replace: true });
  }, [pathname, placeRegionId, allRegions, loading, navigate]);

  // Region / combined view of the last page that named one (also not yet open
  // ones): neutral pages (Impressum, Datenschutz) keep it as their context.
  const [lastPageSlug, setLastPageSlug] = useState(() => readLastPageSlug());
  useEffect(() => {
    if (!urlSlug) return;
    writeLastPageSlug(urlSlug);
    setLastPageSlug(urlSlug);
  }, [urlSlug]);

  const setRegion = useCallback(
    (slug, path = '/') => {
      if (isCombinedViewSlug(slug)) {
        navigate(regionPath(slug, path));
        return;
      }
      if (!isRegionSlug(slug)) return;
      writeLastRegion(slug);
      setStoredSlug(slug);
      navigate(regionPath(slug, path));
    },
    [navigate]
  );

  // Makes a region the remembered one without navigating (accepted moderator invitation).
  const rememberRegion = useCallback((slug) => {
    if (!isRegionSlug(slug)) return;
    writeLastRegion(slug);
    setStoredSlug(slug);
  }, []);

  // "Alle Events ansehen": forget the remembered region and place so `/` shows the neutral
  // country-wide calendar (fM1HxaAR).
  const forgetRegion = useCallback(() => {
    clearLastRegion();
    setStoredSlug(null);
    writePlaceSelection(null);
    setPlaceSelectionState(null);
  }, []);

  // `selection` null forgets the place. A selection that comes from the profile keeps its own
  // timestamp (`keepTime`), a new choice is stamped now so the newer one wins on sign-in.
  const setPlaceSelection = useCallback((selection, { keepTime = false } = {}) => {
    const clean = normalizeSelection(
      selection ? { ...selection, updatedAt: keepTime ? selection.updatedAt : Date.now() } : null
    );
    writePlaceSelection(clean);
    setPlaceSelectionState(clean);
  }, []);

  const setEventRegion = useCallback((regionId) => {
    setEventRegionId(isRegionSlug(regionId) ? regionId : null);
  }, []);

  const value = useMemo(() => {
    // Combined view named by the URL, only while it is available (otherwise the
    // route redirects or shows the coming-soon page).
    const urlView = urlSlug ? getCombinedView(urlSlug) : null;
    const combinedView = urlView && isCombinedViewAvailable(urlView, allRegions) ? urlView : null;
    // `/` before the visitor chose anything: every event of the domain's country under the
    // neutral header instead of Vorarlberg (zjQxOON1; only with two or more active regions).
    const startRegions = startViewRegions({
      pathname,
      loading,
      activeCount: activeRegions(allRegions).length,
      multiRegionHint: regionModeHint === REGION_MODE_META_MULTI,
      hasPlaceSelection: Boolean(placeSelection),
      lastRegion: storedSlug,
      country: countryForHost(
        welcomeHostname(),
        typeof navigator !== 'undefined' ? navigator.language : ''
      ),
      regions: allRegions,
    });
    const isNational = Boolean(combinedView || startRegions);
    const comingSoon = Boolean(
      urlSlug &&
      ((urlView && !combinedView) ||
        (isRegionSlug(urlSlug) && !getRegionBySlug(urlSlug, allRegions)?.active))
    );
    const eventRegionComingSoon = Boolean(
      !urlSlug && eventRegionId && !getRegionBySlug(eventRegionId, allRegions)?.active
    );
    // Dark launch: with fewer than two active regions nothing below changes the header.
    const regionMode = !loading && activeRegions(allRegions).length >= 2;
    // "Event erstellen" for a region that is not open yet (`/admin/new?region=<slug>`, from
    // its coming-soon page): the form reads the region from the address itself.
    const formRegion = pathname === '/admin/new' ? new URLSearchParams(search).get('region') : null;
    const eventFormComingSoon = Boolean(
      regionMode && isRegionSlug(formRegion) && !getRegionBySlug(formRegion, allRegions)?.active
    );
    // "Wo suchst du?" page (RegionChooser): `/regionen` opened on purpose, or `/` and
    // `/verzeichnis` while nothing is remembered (place, chooser seen, active last region).
    // While the region config loads, the prerender's multi-region hint decides, so a
    // first-time visitor never sees the Vorarlberg calendar before the chooser (eFPKzCr7).
    const regionChooserOpen = shouldOpenRegionChooser({
      pathname,
      loading,
      activeCount: activeRegions(allRegions).length,
      multiRegionHint: regionModeHint === REGION_MODE_META_MULTI,
      regionModeUnknown: regionModeHint === REGION_MODE_META_UNKNOWN,
      // On deintribe the welcome pop-up asks "Wo suchst du?" on `/` instead (first visit).
      chooserSeen: readRegionChooserSeen() || shouldShowWelcome(welcomeHostname(), pathname),
      hasPlaceSelection: Boolean(placeSelection),
      lastRegion: readLastRegion(),
      regions: allRegions,
    });
    // Pages without a region in their address (Verwaltung, Favoriten, Profil, ...) while the
    // visitor's chosen place lies in a region that is not open yet: neutral header instead of
    // the Vorarlberg fallback (Trello gflD7CXa, 6uzk1bHG). Not on `/` and `/verzeichnis`
    // (they show the default region's calendar) nor on event pages (the event's region).
    const placeRegion = placeSelection?.regionId
      ? getRegionBySlug(placeSelection.regionId, allRegions)
      : null;
    // The same while no region is remembered at all (e.g. the e-mail confirmation opened in
    // another browser): Vorarlberg is never named without a reason (NK7os0Tf).
    const placeComingSoon = Boolean(
      regionMode &&
      !urlSlug &&
      !eventRegionId &&
      !CHOOSER_PATHS.includes(pathname) &&
      !(placeRegion ?? getRegionBySlug(storedSlug, allRegions))?.active
    );
    // Neutral header ("Dein Kalender"): region chooser, coming-soon pages, the event
    // form for a region that is not open yet, pages without a region for such a region and
    // Impressum / Datenschutz.
    const neutralHeader =
      comingSoon ||
      placeComingSoon ||
      eventRegionComingSoon ||
      eventFormComingSoon ||
      pathname === REGIONS_PAGE_PATH ||
      regionChooserOpen ||
      Boolean(startRegions) ||
      (regionMode && isNeutralPagePath(pathname));
    // Region or combined view the page belongs to: its address, on a neutral page the
    // one the visitor came from (dark launch: only with two or more active regions).
    const pageSlug =
      urlSlug ?? (regionMode && isNeutralPagePath(pathname) ? (lastPageSlug ?? storedSlug) : null);
    const regionId =
      !urlSlug && eventRegionId
        ? eventRegionId
        : resolveCurrentRegionId({
            urlSlug,
            storedSlug: placeSelection?.regionId ?? storedSlug,
            regions: allRegions,
          });
    const activeList = activeRegions(allRegions);
    // Region the page's wording names (null: none); differs from `region` only on pages
    // with a neutral header, where `region` is the Vorarlberg fallback (bUcG9rBf).
    const namedId = namedRegionId({
      regionMode,
      neutralHeader,
      regionId,
      pageSlug,
      formRegionId: formRegion,
      eventRegionId,
      placeRegionId: placeSelection?.regionId ?? null,
    });
    return {
      region: getRegionBySlug(regionId, allRegions),
      regionId,
      namedRegion: namedId ? getRegionBySlug(namedId, allRegions) : null,
      regions: activeRegions(allRegions),
      allRegions,
      isNational,
      combinedView,
      // True on the coming-soon page of a region/view that is not open yet.
      comingSoon,
      neutralHeader,
      // Region / combined-view slug of the page (see above), null on other pages.
      pageSlug,
      // Region of the open event page (null elsewhere): header links follow it.
      eventRegionId,
      // True while the "Wo suchst du?" page (RegionChooser) covers the page.
      regionChooserOpen,
      // Open only because the page cannot know yet whether two regions are active: the
      // chooser covers the page empty (no Vorarlberg calendar flash, eFPKzCr7) until it knows.
      regionChooserPending:
        regionChooserOpen && loading && regionModeHint !== REGION_MODE_META_MULTI,
      // Active regions the current combined view covers ([] outside one).
      // The neutral start calendar: the regions of the domain's country (also not open yet).
      combinedRegions: combinedView
        ? combinedViewRegions(combinedView, allRegions)
        : (startRegions ?? []),
      // Combined views that are available (enough active regions).
      combinedViews: availableCombinedViews(allRegions),
      loading,
      setRegion,
      rememberRegion,
      forgetRegion,
      setEventRegion,
      placeSelection,
      setPlaceSelection,
      // { lat, lon, km } while the calendar shows everything within the radius, else null.
      radiusFilter: activeRadiusFilter(placeSelection, {
        regionId,
        isNational,
        activeCount: activeList.length,
      }),
    };
  }, [
    urlSlug,
    pathname,
    search,
    eventRegionId,
    storedSlug,
    lastPageSlug,
    allRegions,
    loading,
    regionModeHint,
    setRegion,
    rememberRegion,
    forgetRegion,
    setEventRegion,
    placeSelection,
    setPlaceSelection,
  ]);

  return <RegionContext.Provider value={value}>{children}</RegionContext.Provider>;
}
