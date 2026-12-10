import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, MapPin, X } from 'lucide-react';
import { usePlaceIndexOnDemand } from '../hooks/usePlaceIndexOnDemand';
import { useRegion } from '../hooks/useRegion';
import { buildRegionEntries, loadGeoShapes, loadPlaceIndex } from '../lib/placeData';
import { resolveEventColor } from '../utils/categoryColors';
import { locatePosition } from '../utils/geoRegion';
import { assignmentForEntry } from '../utils/placeDistrict';
import { welcomePlaceholderForHost } from '../utils/placeExamples';
import { regionIdForEntry } from '../utils/placeSelection';
import {
  applyButtonLabel,
  moreButtonLabel,
  selectedChipNeedsDarkText,
  splitCategories,
  welcomeHostname,
} from '../utils/welcomeDialog';
import PlaceSearch from './PlaceSearch';
import './WelcomeDialog.css';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href]';

const LOCATE_MESSAGES = {
  locating: 'Dein Standort wird bestimmt …',
  denied:
    'Du hast den Zugriff auf deinen Standort nicht erlaubt. Kein Problem: Bitte gib deinen Ort selbst ein.',
  failed: 'Dein Standort konnte gerade nicht bestimmt werden. Bitte gib deinen Ort selbst ein.',
  unsupported:
    'Dein Browser kann deinen Standort nicht bestimmen. Bitte gib deinen Ort selbst ein.',
};

function CategoryBubble({ category, color, pressed, onToggle }) {
  return (
    <button
      type="button"
      className={`filter-chip filter-chip--category welcome-chip${
        selectedChipNeedsDarkText(color) ? ' welcome-chip--dark-text' : ''
      }`}
      data-category={category}
      style={{ '--category-color': color }}
      onClick={() => onToggle(category)}
      aria-pressed={pressed}
    >
      <span className="welcome-chip-dot" aria-hidden="true" />
      <Check size={14} className="filter-chip-icon" aria-hidden="true" />
      <span>{category}</span>
    </button>
  );
}

/**
 * Welcome pop-up of the calendar on the deintribe domains (first visit, see
 * utils/welcomeDialog.js): categories as bubbles inside a sentence and "Wo suchst du?" (place
 * search or the device location). Nothing is applied while it is open; "Events anzeigen" hands
 * `{ categories, place }` to `onApply`, which sets the calendar's own filter state. `onShowAll`
 * ("Alle Events ansehen") and `onClose` (X, Escape, click next to it) close it without filters.
 * Portal, Escape, focus trap and scroll lock as in RegionPickerModal.
 */
export default function WelcomeDialog({
  open,
  categories = [],
  colorByName,
  initialCategories = [],
  onApply,
  onShowAll,
  onClose,
}) {
  const { allRegions } = useRegion();
  const dialogRef = useRef(null);
  const placeFieldRef = useRef(null);
  const titleId = useId();
  const moreId = useId();
  const [picked, setPicked] = useState(() => initialCategories);
  const [moreOpen, setMoreOpen] = useState(false);
  const [place, setPlace] = useState(null);
  const [locateState, setLocateState] = useState('idle');
  const alive = useRef(true);
  // Example place matches the domain: Dornbirn on .at, Berlin on .de, Zürich on .ch.
  const placePlaceholder = useMemo(
    () =>
      welcomePlaceholderForHost(
        welcomeHostname(),
        typeof navigator !== 'undefined' ? navigator.language : undefined
      ),
    []
  );

  const { index, failed, request: requestIndex } = usePlaceIndexOnDemand();
  const regionEntries = useMemo(
    () => (index ? buildRegionEntries(index, allRegions) : []),
    [index, allRegions]
  );

  // A fresh draft each time it opens ("Interessen ändern" starts from the current filter).
  useEffect(() => {
    if (!open) return;
    setPicked(initialCategories);
    setMoreOpen(false);
    setPlace(null);
    setLocateState('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        // The search field first closes its own suggestions / clears itself.
        const t = e.target;
        if (t?.getAttribute?.('role') === 'combobox' && t.value) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(dialogRef.current?.querySelectorAll(FOCUSABLE) ?? []);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = dialogRef.current?.contains(active) && active !== dialogRef.current;
      if (!inside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previousFocus && typeof previousFocus.focus === 'function' && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  const { featured, rest } = splitCategories(categories);
  const pickedInRest = rest.filter((c) => picked.includes(c)).length;
  const colorFor = (category) => resolveEventColor({ category }, colorByName);
  const toggle = (category) =>
    setPicked((prev) =>
      prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]
    );
  const nearbyOn = place?.source === 'device';

  const chooseEntry = (entry) => {
    setLocateState('idle');
    setPlace({
      label: entry.name,
      lat: entry.lat,
      lon: entry.lon,
      regionId: regionIdForEntry(entry, allRegions),
      bezirk: assignmentForEntry(entry, allRegions)?.bezirk ?? '',
      source: 'search',
    });
  };

  const locateFailed = (state) => {
    if (!alive.current) return;
    setLocateState(state);
    setPlace((prev) => (prev?.source === 'device' ? null : prev));
    placeFieldRef.current?.querySelector('input')?.focus();
  };

  // Asked only on this click, never on its own. Only the nearest place of the bundled list is
  // kept, never the exact position (as in PlacePicker).
  const toggleNearby = () => {
    if (nearbyOn) {
      setPlace(null);
      setLocateState('idle');
      return;
    }
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      locateFailed('unsupported');
      return;
    }
    setLocateState('locating');
    geo.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const loaded = index ?? (await loadPlaceIndex());
          let shapes = null;
          try {
            shapes = (await loadGeoShapes()).admin;
          } catch {
            // without outlines: the nearest place and its region
          }
          const located = locatePosition(latitude, longitude, loaded, allRegions, shapes);
          if (!located) {
            locateFailed('failed');
            return;
          }
          if (!alive.current) return;
          const { place: near, regionId } = located;
          setPlace({
            label: near.name,
            lat: near.lat,
            lon: near.lon,
            regionId,
            bezirk: assignmentForEntry(near, allRegions)?.bezirk ?? '',
            source: 'device',
          });
          setLocateState('idle');
        } catch {
          locateFailed('failed');
        }
      },
      (error) => locateFailed(error?.code === 1 ? 'denied' : 'failed'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 }
    );
  };

  return createPortal(
    <div
      className="welcome-dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="welcome-dialog-backdrop"
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="welcome-dialog"
        data-testid="welcome-dialog"
      >
        <button
          type="button"
          className="welcome-dialog-close"
          onClick={onClose}
          aria-label="Schließen"
        >
          <X size={22} aria-hidden="true" />
        </button>

        <div className="welcome-dialog-body">
          <p className="welcome-dialog-eyebrow">Dein Kalender für bewusste Events</p>
          <h2 id={titleId} className="welcome-dialog-title">
            Finde Events. Finde Menschen.
          </h2>

          {categories.length > 0 && (
            <div className="welcome-dialog-interests">
              <div className="welcome-dialog-sentence">
                <span className="welcome-dialog-sentence-text">Dein Kalender für</span>
                {featured.map((category) => (
                  <CategoryBubble
                    key={category}
                    category={category}
                    color={colorFor(category)}
                    pressed={picked.includes(category)}
                    onToggle={toggle}
                  />
                ))}
                {rest.length > 0 && (
                  <>
                    <span className="welcome-dialog-sentence-text">und</span>
                    <button
                      type="button"
                      className="welcome-dialog-more"
                      aria-expanded={moreOpen}
                      aria-controls={moreId}
                      onClick={() => setMoreOpen((v) => !v)}
                      data-testid="welcome-dialog-more"
                    >
                      <span>{moreButtonLabel(rest.length, pickedInRest, moreOpen)}</span>
                      <ChevronDown
                        size={16}
                        className="welcome-dialog-more-icon"
                        aria-hidden="true"
                      />
                    </button>
                  </>
                )}
              </div>
              {rest.length > 0 && (
                <div id={moreId} className="welcome-dialog-rest" hidden={!moreOpen}>
                  <div className="filter-quick-actions welcome-dialog-quick-actions">
                    <button
                      type="button"
                      onClick={() =>
                        setPicked((prev) => [...prev, ...rest.filter((c) => !prev.includes(c))])
                      }
                    >
                      Alle
                    </button>
                    <button
                      type="button"
                      onClick={() => setPicked((prev) => prev.filter((c) => !rest.includes(c)))}
                    >
                      Keine
                    </button>
                  </div>
                  <div className="welcome-dialog-rest-chips">
                    {rest.map((category) => (
                      <CategoryBubble
                        key={category}
                        category={category}
                        color={colorFor(category)}
                        pressed={picked.includes(category)}
                        onToggle={toggle}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <hr className="welcome-dialog-divider" />

          <div className="welcome-dialog-where">
            <h3 className="welcome-dialog-subtitle">Wo suchst du?</h3>
            <div className="welcome-dialog-place-row">
              <div className="welcome-dialog-place" ref={placeFieldRef}>
                <PlaceSearch
                  index={index}
                  regionEntries={regionEntries}
                  onChoose={chooseEntry}
                  onNeedIndex={requestIndex}
                  label="Ort"
                  placeholder={placePlaceholder}
                  icon={MapPin}
                />
              </div>
              <button
                type="button"
                className="welcome-dialog-nearby"
                aria-pressed={nearbyOn || locateState === 'locating'}
                disabled={locateState === 'locating'}
                onClick={toggleNearby}
                data-testid="welcome-dialog-nearby"
              >
                <MapPin size={18} aria-hidden="true" />
                <span>In meiner Nähe</span>
              </button>
            </div>
            {failed && (
              <p className="welcome-dialog-hint" role="alert">
                Die Ortsliste konnte nicht geladen werden. Bitte versuche es später noch einmal.
              </p>
            )}
            {place && (
              <p className="welcome-dialog-chosen" data-testid="welcome-dialog-chosen">
                <MapPin size={16} aria-hidden="true" />
                <strong>{place.label}</strong>
              </p>
            )}
            <p className="welcome-dialog-hint" role="status" aria-live="polite">
              {LOCATE_MESSAGES[locateState] ?? ''}
            </p>
          </div>
        </div>

        <div className="welcome-dialog-actions">
          <button
            type="button"
            className="btn btn-primary welcome-dialog-apply"
            onClick={() => onApply({ categories: picked, place })}
            data-testid="welcome-dialog-apply"
          >
            <span>{applyButtonLabel(picked.length)}</span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="welcome-dialog-all"
            onClick={onShowAll}
            data-testid="welcome-dialog-all"
          >
            Alle Events ansehen
          </button>
        </div>

        <p className="welcome-dialog-legal">
          <Link to="/impressum" onClick={onClose}>
            Impressum
          </Link>
          <span aria-hidden="true"> · </span>
          <Link to="/datenschutz" onClick={onClose}>
            Datenschutzerklärung
          </Link>
        </p>
      </section>
    </div>,
    document.body
  );
}
