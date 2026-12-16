import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Heart, SlidersHorizontal, X } from 'lucide-react';
import { DATE_FILTER_OPTIONS } from '../utils/dateQuickFilters';
import { bezirkLabel } from '../utils/regions';
import { resolveEventColor } from '../utils/categoryColors';
import './CalendarFilters.css';

// Admin-only trial of a filter bar in the style of a web shop (Trello: Filterleiste links).
// Desktop: sticky column left of the event list. Phone: a "Filter" button above the list that
// opens a bottom sheet with the same sections and a "n Events anzeigen" button. Same state and
// same counts as the chip panel in CalendarPage; only the presentation differs.

const COLLAPSED_ROWS = 6;

function Row({ checked, onChange, label, count, color, testId, icon }) {
  return (
    <label className="cf-row" data-checked={checked} data-empty={count === 0}>
      <input
        type="checkbox"
        className="cf-checkbox"
        checked={checked}
        onChange={onChange}
        data-testid={testId}
      />
      <span className="cf-box" aria-hidden="true">
        <Check size={12} />
      </span>
      {icon ? (
        icon
      ) : color ? (
        <span className="cf-dot" style={{ background: color }} aria-hidden="true" />
      ) : null}
      <span className="cf-row-label">{label}</span>
      {count !== undefined && <span className="cf-row-count">{count}</span>}
    </label>
  );
}

// A group with a heading, optional "Zurücksetzen" and "Mehr anzeigen" beyond COLLAPSED_ROWS.
// Selected rows always stay visible even when the group is collapsed.
function Group({ title, selectedCount, onClear, items, renderItem, isSelected, testId }) {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(true);
  const overflow = items.length > COLLAPSED_ROWS;
  const visible =
    expanded || !overflow
      ? items
      : items.filter((item, index) => index < COLLAPSED_ROWS || isSelected(item));
  const hidden = items.length - visible.length;
  return (
    <section className="cf-group" data-testid={testId}>
      <div className="cf-group-head">
        <button
          type="button"
          className="cf-group-toggle"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span>{title}</span>
          <ChevronDown size={16} className="cf-group-chevron" aria-hidden="true" />
        </button>
        {selectedCount > 0 && onClear && (
          <button type="button" className="cf-link" onClick={onClear}>
            Löschen
          </button>
        )}
      </div>
      {open && (
        <div className="cf-group-body">
          {visible.map(renderItem)}
          {overflow && (hidden > 0 || expanded) && (
            <button
              type="button"
              className="cf-link cf-more"
              onClick={() => setExpanded((p) => !p)}
            >
              {expanded ? 'Weniger anzeigen' : `${hidden} weitere anzeigen`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function FilterSections({
  facetCounts,
  dateFilter,
  onToggleDate,
  categories,
  selectedCategories,
  onToggleCategory,
  onClearCategories,
  categoryColorByName,
  ortLabel,
  ortChips,
  onlineLocation,
  selectedOrte,
  onToggleOrt,
  onClearOrte,
  districtColorFor,
  showFavorites,
  onlyFavorites,
  onToggleFavorites,
  extra,
}) {
  const visibleCategories = categories.filter(
    (category) => (facetCounts.category[category] || 0) > 0 || selectedCategories.includes(category)
  );
  const orte = [...ortChips, onlineLocation];
  return (
    <>
      <Group
        title="Datum"
        testId="cf-group-date"
        items={DATE_FILTER_OPTIONS}
        isSelected={(option) => dateFilter === option.id}
        selectedCount={dateFilter ? 1 : 0}
        onClear={dateFilter ? () => onToggleDate(dateFilter) : undefined}
        renderItem={({ id, label }) => (
          <Row
            key={id}
            checked={dateFilter === id}
            onChange={() => onToggleDate(id)}
            label={label}
            count={facetCounts.date[id]}
            testId={`cf-date-${id}`}
          />
        )}
      />
      <Group
        title="Kategorie"
        testId="cf-group-category"
        items={visibleCategories}
        isSelected={(category) => selectedCategories.includes(category)}
        selectedCount={selectedCategories.length}
        onClear={onClearCategories}
        renderItem={(category) => (
          <Row
            key={category}
            checked={selectedCategories.includes(category)}
            onChange={() => onToggleCategory(category)}
            label={category}
            count={facetCounts.category[category] || 0}
            color={resolveEventColor({ category }, categoryColorByName)}
          />
        )}
      />
      <Group
        title={ortLabel}
        testId="cf-group-ort"
        items={orte}
        isSelected={(ort) => selectedOrte.includes(ort)}
        selectedCount={selectedOrte.length}
        onClear={onClearOrte}
        renderItem={(ort) => (
          <Row
            key={ort}
            checked={selectedOrte.includes(ort)}
            onChange={() => onToggleOrt(ort)}
            label={ort === onlineLocation ? ort : bezirkLabel(ort)}
            count={facetCounts.ort[ort] || 0}
            color={districtColorFor(ort)}
            testId={ort === onlineLocation ? 'cf-ort-online' : undefined}
          />
        )}
      />
      {showFavorites && (
        <section className="cf-group" data-testid="cf-group-favorites">
          <div className="cf-group-head">
            <span className="cf-group-title">Meine Events</span>
          </div>
          <div className="cf-group-body">
            <Row
              checked={onlyFavorites}
              onChange={onToggleFavorites}
              label="Meine Favoriten"
              testId="cf-favorites"
              icon={<Heart size={14} className="cf-heart" aria-hidden="true" />}
            />
          </div>
        </section>
      )}
      {extra}
    </>
  );
}

// Desktop: the sticky column.
export function FilterSidebar({ activeFilterCount, onReset, ...sections }) {
  return (
    <aside className="cf-sidebar" aria-label="Filter" data-testid="cf-sidebar">
      <div className="cf-sidebar-head">
        <h2 className="cf-title">Filter</h2>
        {activeFilterCount > 0 && (
          <button type="button" className="cf-link" onClick={onReset} data-testid="cf-reset">
            Alle zurücksetzen
          </button>
        )}
      </div>
      <FilterSections {...sections} />
    </aside>
  );
}

// Phone: the "Filter" button above the list.
export function FilterToolbar({ activeFilterCount, onOpen, buttonRef }) {
  return (
    <div className="cf-toolbar">
      <button
        type="button"
        className="cf-toolbar-button"
        onClick={onOpen}
        ref={buttonRef}
        data-testid="cf-open"
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        <span>Filter</span>
        {activeFilterCount > 0 && <span className="cf-badge">{activeFilterCount}</span>}
      </button>
    </div>
  );
}

// Phone: the bottom sheet. Portal, Escape, scroll lock and focus return as in the other dialogs.
export function FilterSheet({
  open,
  onClose,
  resultCount,
  activeFilterCount,
  onReset,
  ...sections
}) {
  const sheetRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="cf-sheet-backdrop" onClick={onClose} data-testid="cf-sheet-backdrop">
      <div
        className="cf-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Filter"
        tabIndex={-1}
        ref={sheetRef}
        onClick={(event) => event.stopPropagation()}
        data-testid="cf-sheet"
      >
        <div className="cf-sheet-head">
          <h2 className="cf-title">Filter</h2>
          <button type="button" className="cf-close" onClick={onClose} aria-label="Schließen">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="cf-sheet-body">
          <FilterSections {...sections} />
        </div>
        <div className="cf-sheet-foot">
          {activeFilterCount > 0 && (
            <button type="button" className="btn btn-secondary" onClick={onReset}>
              Zurücksetzen
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary cf-apply"
            onClick={onClose}
            data-testid="cf-apply"
          >
            {resultCount === 1 ? '1 Event anzeigen' : `${resultCount} Events anzeigen`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Floating switch between the old chip panel and the new filter bar (admins only).
export function FilterLayoutToggle({ value, onChange }) {
  return (
    <button
      type="button"
      className="cf-layout-toggle"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      data-testid="cf-layout-toggle"
      title="Nur für Admins sichtbar"
    >
      <span className="cf-layout-toggle-track" aria-hidden="true">
        <span className="cf-layout-toggle-thumb" />
      </span>
      <span>Neue Filteransicht</span>
    </button>
  );
}
