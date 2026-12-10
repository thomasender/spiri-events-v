import { useId, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { usePlaceIndexOnDemand } from '../hooks/usePlaceIndexOnDemand';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useRegion } from '../hooks/useRegion';
import { buildRegionEntries, loadGeoShapes, loadPlaceIndex } from '../lib/placeData';
import { locatePosition } from '../utils/geoRegion';
import { COUNTRY_VIEWS } from '../utils/mapRadius';
import { countryForHost } from '../utils/placeExamples';
import { nearestPlace } from '../utils/placeSearch';
import {
  DEFAULT_RADIUS_KM,
  MAX_RADIUS_KM,
  MIN_RADIUS_KM,
  clampRadius,
  normalizeSelection,
  regionIdForEntry,
} from '../utils/placeSelection';
import LocateRegionButton, { LocateTrigger, useLocateRegion } from './LocateRegionButton';
import PlaceMapLazy from './PlaceMapLazy';
import PlaceSearch from './PlaceSearch';
import './PlacePicker.css';

const PROGRESSIVE_DEFAULT_RADIUS_KM = 20;
// A tap on the map takes the nearest place of the list within this distance.
const MAP_PICK_MAX_KM = 30;
// Phones: the location button is only a symbol inside the place field (pop-up with map).
const PHONE_QUERY = '(max-width: 480px)';

/** "25 km", or "nur Bregenz" for 0 km (only events in the place itself, plus online ones). */
function radiusText(km, label) {
  return km === 0 ? `nur ${label || 'dieser Ort'}` : `${km} km`;
}

/**
 * "Wo bist du?": the two steps of the location based region choice. 1. a place (typed, or
 * the shared device location snapped to the nearest place of the bundled list), 2. a radius
 * (slider 0 to 50 km; 0 = only the place itself).
 * Nothing is saved until "Übernehmen"; then `onApply(selection)` gets
 * `{ label, lat, lon, radiusKm, regionId, source }`. The region (and with it the calendar
 * title) comes from the place; the events shown are all those within the radius.
 * `progressive` (first-visit page): Umkreis shows once a place is chosen, the apply button
 * (and `afterApply`) as soon as a place is chosen; the slider starts at
 * PROGRESSIVE_DEFAULT_RADIUS_KM (20) instead of 25. Used by the first-visit page, `/regionen` and the pop-up of the header button.
 * `withMap` (only the pop-up "Wo bist du?"): an OpenStreetMap map below the slider. A tap
 * there chooses the nearest place of the list (like a typed one, source 'search'); the circle
 * shows the radius, its handle and two fingers change it, on the same state as the slider.
 * With the map the chosen place is not repeated as text (the map shows it), and on a phone
 * "Meinen Standort verwenden" is only a symbol at the right end of the place field.
 */
export default function PlacePicker({
  onApply,
  applyLabel = 'Übernehmen',
  progressive = false,
  afterApply = null,
  withMap = false,
}) {
  const { allRegions, placeSelection } = useRegion();
  // The place list is loaded once the search field is used, not when the picker opens.
  const { index, failed, request: requestIndex } = usePlaceIndexOnDemand();
  const [draft, setDraft] = useState(() => (placeSelection ? { ...placeSelection } : null));
  const [radiusKm, setRadiusKm] = useState(
    placeSelection ? clampRadius(placeSelection.radiusKm) : progressive ? null : DEFAULT_RADIUS_KM
  );
  const [mapHint, setMapHint] = useState('');
  const sliderId = useId();
  const fallbackRadius = progressive ? PROGRESSIVE_DEFAULT_RADIUS_KM : DEFAULT_RADIUS_KM;
  const shownRadius = radiusKm ?? fallbackRadius;
  // First view of the map without a place: the country of the domain.
  const startView = useMemo(() => {
    if (!withMap || typeof window === 'undefined') return null;
    return COUNTRY_VIEWS[countryForHost(window.location.hostname, window.navigator?.language)];
  }, [withMap]);

  const regionEntries = useMemo(
    () => (index ? buildRegionEntries(index, allRegions) : []),
    [index, allRegions]
  );

  const chooseEntry = (entry) => {
    const regionId = regionIdForEntry(entry, allRegions);
    setMapHint('');
    setDraft({ label: entry.name, lat: entry.lat, lon: entry.lon, regionId, source: 'search' });
  };

  // A tap on the map: the nearest place of the bundled list, as if it had been typed.
  const onMapPick = async (lat, lon) => {
    requestIndex();
    let loaded;
    try {
      loaded = index ?? (await loadPlaceIndex());
    } catch {
      setMapHint(
        'Die Ortsliste konnte nicht geladen werden. Bitte versuche es später noch einmal.'
      );
      return;
    }
    const place = nearestPlace(loaded, lat, lon, MAP_PICK_MAX_KM, 0);
    if (!place) {
      setMapHint('Dort gibt es keinen Ort in unserer Liste. Bitte tippe näher an einen Ort.');
      return;
    }
    chooseEntry(place);
  };

  // The shared position is only used here: it is snapped to a place of the list; AT / CH / LI
  // by the outlines, Germany by the nearest German place (utils/geoRegion.js locatePosition).
  const onLocate = async ({ lat, lon }) => {
    const loaded = index ?? (await loadPlaceIndex());
    let shapes = null;
    try {
      shapes = (await loadGeoShapes()).admin;
    } catch {
      // without outlines: the nearest place and its region
    }
    const located = locatePosition(lat, lon, loaded, allRegions, shapes);
    if (!located) return false;
    const { place, regionId } = located;
    setMapHint('');
    setDraft({
      label: place.name,
      lat: place.lat,
      lon: place.lon,
      regionId,
      source: 'device',
    });
    return true;
  };
  const locateController = useLocateRegion(onLocate);
  const phone = useMediaQuery(PHONE_QUERY);
  const locateInField = withMap && phone;

  const apply = () => {
    const selection = normalizeSelection({ ...draft, radiusKm: shownRadius });
    if (selection) onApply(selection);
  };

  const regionName = draft?.regionId ? allRegions.find((r) => r.id === draft.regionId)?.name : null;
  const shownText = radiusText(shownRadius, draft?.label);

  return (
    <div
      className={`place-picker${withMap ? ' place-picker--map' : ''}`}
      data-testid="place-picker"
    >
      <div className="place-picker-place-row">
        <PlaceSearch
          index={index}
          regionEntries={regionEntries}
          onChoose={chooseEntry}
          onNeedIndex={requestIndex}
          fieldAction={
            locateInField ? <LocateTrigger controller={locateController} iconOnly /> : null
          }
        />
        <LocateRegionButton
          onLocate={onLocate}
          controller={locateController}
          showTrigger={!locateInField}
        />
      </div>
      {failed && (
        <p className="place-picker-error" role="alert">
          Die Ortsliste konnte nicht geladen werden. Bitte versuche es später noch einmal.
        </p>
      )}

      {draft && !withMap && (
        <p className="place-picker-chosen" data-testid="place-picker-chosen">
          <MapPin size={16} aria-hidden="true" />
          <span>
            <strong>{draft.label}</strong>
            {regionName && <span className="place-picker-region"> · {regionName}</span>}
          </span>
        </p>
      )}

      {(!progressive || draft) && (
        <fieldset className="place-picker-radius" disabled={!draft}>
          <legend>
            <label htmlFor={sliderId}>Umkreis</label>
          </legend>
          <div className="place-picker-radius-row">
            <input
              id={sliderId}
              type="range"
              className="place-picker-slider"
              min={MIN_RADIUS_KM}
              max={MAX_RADIUS_KM}
              step={1}
              value={shownRadius}
              aria-valuetext={shownText}
              onChange={(e) => setRadiusKm(clampRadius(e.target.value))}
              data-testid="place-picker-radius"
            />
            <output
              htmlFor={sliderId}
              className="place-picker-radius-value"
              data-testid="place-picker-radius-value"
            >
              {shownText}
            </output>
          </div>
        </fieldset>
      )}

      {withMap && (
        <>
          <PlaceMapLazy
            centre={draft ? { lat: draft.lat, lon: draft.lon } : null}
            radiusKm={shownRadius}
            onPick={onMapPick}
            onRadiusChange={setRadiusKm}
            startView={startView}
          />
          <p className="place-picker-map-hint" role="status" aria-live="polite">
            {mapHint}
          </p>
        </>
      )}

      {(!progressive || draft) && (
        <>
          <button
            type="button"
            className="place-picker-apply"
            disabled={!draft}
            onClick={apply}
            data-testid="place-picker-apply"
          >
            {applyLabel}
          </button>
          {afterApply}
        </>
      )}
    </div>
  );
}
