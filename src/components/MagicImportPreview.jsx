import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ClipboardList,
  Clock,
  ExternalLink,
  FileImage,
  ImagePlus,
  MapPin,
  Pencil,
  Repeat,
  Sparkles,
  Ticket,
  User,
} from 'lucide-react';
import RichTextEditor from './RichTextEditorLazy';
import RichTextView from './RichTextView';
import DistrictBadge from './DistrictBadge';
import { MagicFieldNote } from './MagicImportBlock';
import { coverImageStyle } from '../lib/eventImage';
import { getCategoryFallbackImage } from '../utils/eventFallbacks';
import { CURRENCIES, formatPriceWithCurrency } from '../utils/currency';
import {
  TITLE_MAX_LENGTH,
  KONTAKT_MAX_LENGTH,
  REGISTRATION_MAX_LENGTH,
} from '../utils/contactFormat';
import { FEE_NOTE_MAX_LENGTH, magicFieldState } from '../utils/magicImportMap';
import { isHtmlEmpty } from '../utils/sanitize';
import '../pages/EventDetailPage.css';
import './MagicImportPreview.css';

export const PREVIEW_TEXT = {
  eyebrow: 'Vorschau',
  heading: 'So sieht dein Event aus',
  intro:
    'Prüf die Angaben und tipp auf den Stift, um etwas zu ändern. Gespeichert wird erst im nächsten Schritt.',
  apply: 'Übernehmen',
  cancel: 'Abbrechen',
  edit: (label) => `${label} bearbeiten`,
  toForm: 'Zurück zum Formular',
  restart: 'Neuen Import starten',
  continue: 'Weiter',
  noTitle: 'Titel ergänzen',
  noDescription: 'Beschreibung ergänzen',
  noCategory: 'Kategorie wählen',
  noDate: 'Datum ergänzen',
  noTime: 'Uhrzeit ergänzen',
  noPlace: 'Ort ergänzen',
  noImage: 'Noch kein Titelbild',
  useAsCover: 'Als Titelbild verwenden',
  flyerHint: 'Dein Foto sieht nach einem Flyer aus. Flyer gehören in die Beschreibung.',
  flyerInsert: 'Flyer in die Beschreibung einfügen',
  flyerInserted: 'In die Beschreibung eingefügt',
  coverFailed: 'Dieses Bild konnten wir leider nicht laden.',
  flyerFailed: 'Das Einfügen hat leider nicht geklappt.',
};

const RECURRENCE_LABELS = {
  none: 'Keine Wiederholung',
  weekly: 'Wöchentlich',
  biweekly: 'Zweiwöchentlich',
  monthly: 'Monatlich (gleiches Datum)',
  monthlyWeekday: 'Monatlich (gleicher Wochentag)',
  custom: 'Benutzerdefinierte Termine',
};

function formatDate(iso, withWeekday = true) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('de-DE', {
    ...(withWeekday ? { weekday: 'long' } : {}),
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function recurrenceText(formData) {
  const { recurrence, recurrenceEndDate, customDates = [] } = formData;
  if (!recurrence || recurrence === 'none') return '';
  if (recurrence === 'custom') {
    const dates = [formData.date, ...customDates].filter(Boolean);
    return `An einzelnen Terminen: ${dates.map((d) => formatDate(d, false)).join(', ')}`;
  }
  const label = RECURRENCE_LABELS[recurrence] ?? recurrence;
  return recurrenceEndDate ? `${label} bis ${formatDate(recurrenceEndDate, false)}` : label;
}

function contributionText(formData) {
  if (formData.contribution === 'donation') return 'Freie Spende';
  if (formData.contribution !== 'fee') return 'Kostenlos';
  if (!formData.fee) return formData.feeNote || 'Kostenpflichtig';
  const price = formatPriceWithCurrency(formData.fee, formData.priceCurrency, formData.feeMax);
  return `${price || 'Kostenpflichtig'}${formData.feeNote ? ` / ${formData.feeNote}` : ''}`;
}

/**
 * One editable area of the preview: the view with an always visible pencil button, or the
 * editor in the same place. The editor works on a draft of `keys`: Enter (in a one-line
 * field), "Übernehmen" or leaving the area applies it, Escape or "Abbrechen" throws it away.
 * Focus goes back to the pencil afterwards.
 */
export function InlineEditable({
  label,
  testId,
  values,
  onCommit,
  renderView,
  renderEditor,
  commitOnBlur = true,
  className = '',
  marked = null,
}) {
  const [draft, setDraft] = useState(null);
  const editing = draft !== null;
  const editRef = useRef(null);
  const boxRef = useRef(null);
  const pointerInside = useRef(false);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!editing) return;
    const first = boxRef.current?.querySelector(
      'input:not([type="hidden"]):not([disabled]), select, textarea, [contenteditable="true"]'
    );
    first?.focus();
  }, [editing]);

  const open = () => {
    doneRef.current = false;
    setDraft({ ...values });
  };
  const close = () => {
    doneRef.current = true;
    setDraft(null);
    requestAnimationFrame(() => editRef.current?.focus());
  };
  const commit = () => {
    if (doneRef.current || draft === null) return;
    onCommit(draft);
    close();
  };
  const cancel = () => {
    if (doneRef.current) return;
    close();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancel();
      return;
    }
    if (e.key !== 'Enter' || e.shiftKey) return;
    const t = e.target;
    if (t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.isContentEditable) return;
    if (t.closest?.('.city-select, .kategorie-select')) return;
    e.preventDefault();
    commit();
  };

  const onBlur = (e) => {
    if (!commitOnBlur || pointerInside.current) return;
    if (boxRef.current?.contains(e.relatedTarget)) return;
    commit();
  };

  const stateClass = marked ? ` magic-preview-area--${marked}` : '';

  return (
    <div
      className={`magic-preview-area${editing ? ' magic-preview-area--editing' : ''}${stateClass} ${className}`}
      data-testid={testId}
    >
      {editing ? (
        <div
          ref={boxRef}
          className="magic-preview-editor"
          role="group"
          aria-label={PREVIEW_TEXT.edit(label)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          onMouseDown={() => {
            pointerInside.current = true;
            setTimeout(() => {
              pointerInside.current = false;
            }, 0);
          }}
        >
          {renderEditor({
            draft,
            set: (patch) => setDraft((prev) => ({ ...prev, ...patch })),
          })}
          <div className="magic-preview-editor-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={commit}
              data-testid={testId ? `${testId}-apply` : undefined}
            >
              {PREVIEW_TEXT.apply}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={cancel}
              data-testid={testId ? `${testId}-cancel` : undefined}
            >
              {PREVIEW_TEXT.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="magic-preview-view">
          <div className="magic-preview-view-content">{renderView()}</div>
          <button
            ref={editRef}
            type="button"
            className="magic-preview-edit"
            onClick={open}
            aria-label={PREVIEW_TEXT.edit(label)}
            title={PREVIEW_TEXT.edit(label)}
            data-testid={testId ? `${testId}-edit` : undefined}
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

function Field({ id, label, children }) {
  return (
    <div className="form-group magic-preview-field">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

/**
 * Magic Import preview (docs/magic-import.md): the imported event laid out like the event
 * page (EventDetailPage classes), every area editable in place. All changes go straight into
 * the wizard's formData through `onChange(patch)`; nothing is saved here. Veranstalter and
 * Kontakt are only suggested (`suggestions`), the Social-Media consent is not shown at all.
 */
export default function MagicImportPreview({
  formData,
  onChange,
  magic,
  onAcceptSuggestion,
  categories = [],
  onlineAllowed = true,
  renderCityField,
  cover,
  onUseCover,
  onInsertFlyer,
  renderCoverEditor,
  onToForm,
  onRestart,
  onContinue,
}) {
  const marks = magic?.marks ?? {};
  const hints = magic?.hints ?? {};
  const suggestions = magic?.suggestions ?? {};
  const state = (key) => magicFieldState(marks, formData, key);
  const areaState = (keys) => {
    const states = keys.map(state);
    if (states.includes('missing')) return 'missing';
    if (states.includes('filled')) return 'filled';
    return null;
  };
  // One note per area: keys of the same area (contribution, fee, …) share the same text.
  const notes = (keys) => {
    const seen = new Set();
    return keys.map((key) => {
      if (!state(key) && !suggestions[key]) return null;
      const id = suggestions[key] ? key : `${state(key)}|${hints[key] ?? ''}`;
      if (seen.has(id)) return null;
      seen.add(id);
      return (
        <MagicFieldNote
          key={key}
          state={state(key)}
          hint={hints[key]}
          suggestion={suggestions[key]}
          onAccept={() => onAcceptSuggestion(key)}
          testId={`magic-preview-${key.replace('.', '-')}`}
        />
      );
    });
  };

  const [coverBusy, setCoverBusy] = useState(null);
  const [coverError, setCoverError] = useState('');
  const [inserted, setInserted] = useState(() => new Set());

  const takeCover = async (candidate) => {
    setCoverBusy(candidate.id);
    setCoverError('');
    try {
      const ok = await onUseCover(candidate);
      if (!ok) setCoverError(PREVIEW_TEXT.coverFailed);
    } catch {
      setCoverError(PREVIEW_TEXT.coverFailed);
    } finally {
      setCoverBusy(null);
    }
  };
  const insertFlyer = async (candidate) => {
    setCoverBusy(candidate.id);
    setCoverError('');
    try {
      await onInsertFlyer(candidate);
      setInserted((prev) => new Set(prev).add(candidate.id));
    } catch {
      setCoverError(PREVIEW_TEXT.flyerFailed);
    } finally {
      setCoverBusy(null);
    }
  };

  const candidates = magic?.imageCandidates ?? [];
  const moods = candidates.filter((c) => c.kind !== 'flyer');
  const flyers = candidates.filter((c) => c.kind === 'flyer');
  const timeText = formData.time
    ? `${formData.time}${formData.endTime ? ` – ${formData.endTime}` : ''} Uhr`
    : '';

  return (
    <section
      className="magic-preview"
      aria-labelledby="magic-preview-heading"
      data-testid="magic-preview"
    >
      <div className="magic-preview-intro">
        <p className="magic-import-eyebrow">
          <Sparkles size={14} aria-hidden="true" />
          {PREVIEW_TEXT.eyebrow}
        </p>
        <h2 id="magic-preview-heading" className="magic-import-heading">
          {PREVIEW_TEXT.heading}
        </h2>
        <p className="magic-import-description">{PREVIEW_TEXT.intro}</p>
      </div>

      <div className="magic-preview-page">
        <header className="event-header">
          <InlineEditable
            label="Titelbild"
            testId="magic-preview-image"
            values={{}}
            onCommit={() => {}}
            commitOnBlur={false}
            renderView={() => (
              <div className="event-image-wrapper">
                <img
                  src={cover?.url || getCategoryFallbackImage(formData.category)}
                  alt={cover?.url ? formData.title : ''}
                  className="event-image loaded"
                  style={cover?.url ? coverImageStyle(cover.focalPoint, cover.zoom) : undefined}
                />
                {!cover?.url && (
                  <span className="magic-preview-image-empty">
                    <ImagePlus size={18} aria-hidden="true" />
                    {PREVIEW_TEXT.noImage}
                  </span>
                )}
              </div>
            )}
            renderEditor={() => renderCoverEditor()}
          />
          {(moods.length > 0 || flyers.length > 0) && (
            <div className="magic-preview-images" data-testid="magic-preview-images">
              {moods.map((c) => (
                <div key={c.id} className="magic-preview-image-option">
                  <img src={c.thumbUrl} alt="" />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => takeCover(c)}
                    disabled={coverBusy !== null}
                    data-testid="magic-preview-use-cover"
                  >
                    {PREVIEW_TEXT.useAsCover}
                  </button>
                </div>
              ))}
              {flyers.map((c) => (
                <div key={c.id} className="magic-preview-image-option">
                  <img src={c.thumbUrl} alt="" />
                  <div>
                    <p className="magic-preview-flyer-hint">{PREVIEW_TEXT.flyerHint}</p>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => insertFlyer(c)}
                      disabled={coverBusy !== null || inserted.has(c.id)}
                      data-testid="magic-preview-insert-flyer"
                    >
                      <FileImage size={16} aria-hidden="true" />
                      {inserted.has(c.id) ? PREVIEW_TEXT.flyerInserted : PREVIEW_TEXT.flyerInsert}
                    </button>
                  </div>
                </div>
              ))}
              {coverError && (
                <p className="error-text" role="alert">
                  {coverError}
                </p>
              )}
            </div>
          )}

          <InlineEditable
            label="Titel"
            testId="magic-preview-title"
            marked={areaState(['title'])}
            values={{ title: formData.title }}
            onCommit={(d) => onChange({ title: d.title.slice(0, TITLE_MAX_LENGTH) })}
            renderView={() => (
              <>
                <h1 className="event-title">{formData.title || PREVIEW_TEXT.noTitle}</h1>
                {notes(['title'])}
              </>
            )}
            renderEditor={({ draft, set }) => (
              <Field id="magic-preview-title-input" label="Titel *">
                <input
                  id="magic-preview-title-input"
                  type="text"
                  value={draft.title}
                  maxLength={TITLE_MAX_LENGTH}
                  onChange={(e) => set({ title: e.target.value })}
                />
              </Field>
            )}
          />

          <div className="event-meta-row">
            <InlineEditable
              label="Kategorie"
              testId="magic-preview-category"
              className="magic-preview-inline"
              marked={areaState(['category'])}
              values={{ category: formData.category }}
              onCommit={(d) => onChange({ category: d.category })}
              renderView={() => (
                <>
                  <div className="event-categories">
                    <span className="category-chip">
                      {formData.category || PREVIEW_TEXT.noCategory}
                    </span>
                  </div>
                  {notes(['category'])}
                </>
              )}
              renderEditor={({ draft, set }) => (
                <Field id="magic-preview-category-input" label="Kategorie *">
                  <select
                    id="magic-preview-category-input"
                    value={draft.category}
                    onChange={(e) => set({ category: e.target.value })}
                  >
                    <option value="">Bitte wählen …</option>
                    {[...new Set([...categories, formData.category].filter(Boolean))].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            />
            <InlineEditable
              label="Beitrag"
              testId="magic-preview-contribution"
              className="magic-preview-inline"
              marked={areaState(['contribution', 'fee', 'feeMax', 'feeNote', 'firstSessionFree'])}
              values={{
                contribution: formData.contribution,
                fee: formData.fee,
                feeMax: formData.feeMax,
                feeNote: formData.feeNote,
                priceCurrency: formData.priceCurrency,
                firstSessionFree: formData.firstSessionFree,
              }}
              onCommit={(d) =>
                onChange(
                  d.contribution === 'fee'
                    ? { ...d, feeNote: String(d.feeNote ?? '').slice(0, FEE_NOTE_MAX_LENGTH) }
                    : { contribution: d.contribution }
                )
              }
              renderView={() => (
                <>
                  <span className="magic-preview-badges">
                    <span
                      className={`event-badge ${
                        formData.contribution === 'fee'
                          ? 'badge--fee'
                          : formData.contribution === 'donation'
                            ? 'badge--donation'
                            : 'badge--free'
                      }`}
                    >
                      <Ticket size={14} aria-hidden="true" />
                      <span>{contributionText(formData)}</span>
                    </span>
                    {formData.contribution === 'fee' && formData.firstSessionFree && (
                      <span className="event-badge badge--free">
                        <span>1. Einheit gratis</span>
                      </span>
                    )}
                  </span>
                  {notes(['contribution', 'fee', 'feeMax', 'feeNote', 'firstSessionFree'])}
                </>
              )}
              renderEditor={({ draft, set }) => (
                <>
                  <fieldset className="magic-preview-radios">
                    <legend>Beitrag</legend>
                    {[
                      ['free', 'Kostenlos'],
                      ['fee', 'Gebühr'],
                      ['donation', 'Freie Spende'],
                    ].map(([value, text]) => (
                      <label key={value} className="checkbox-label checkbox-label--inline">
                        <input
                          type="radio"
                          name="magic-preview-contribution"
                          value={value}
                          checked={draft.contribution === value}
                          onChange={() => set({ contribution: value })}
                        />
                        <span>{text}</span>
                      </label>
                    ))}
                  </fieldset>
                  {draft.contribution === 'fee' && (
                    <div className="magic-preview-row">
                      <Field id="magic-preview-fee" label="Betrag">
                        <input
                          id="magic-preview-fee"
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.fee}
                          onChange={(e) => set({ fee: e.target.value })}
                        />
                      </Field>
                      <Field id="magic-preview-fee-max" label="Betrag bis">
                        <input
                          id="magic-preview-fee-max"
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.feeMax}
                          onChange={(e) => set({ feeMax: e.target.value })}
                        />
                      </Field>
                      <Field id="magic-preview-fee-note" label="Einheit">
                        <input
                          id="magic-preview-fee-note"
                          type="text"
                          maxLength={FEE_NOTE_MAX_LENGTH}
                          value={draft.feeNote}
                          onChange={(e) => set({ feeNote: e.target.value })}
                        />
                      </Field>
                      <Field id="magic-preview-currency" label="Währung">
                        <select
                          id="magic-preview-currency"
                          value={draft.priceCurrency}
                          onChange={(e) => set({ priceCurrency: e.target.value })}
                        >
                          {CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <label className="checkbox-label checkbox-label--inline">
                        <input
                          type="checkbox"
                          checked={draft.firstSessionFree === true}
                          onChange={(e) => set({ firstSessionFree: e.target.checked })}
                        />
                        <span>1. Einheit gratis</span>
                      </label>
                    </div>
                  )}
                </>
              )}
            />
          </div>
        </header>

        <div className="event-description">
          <h3>Über das Event</h3>
          <InlineEditable
            label="Beschreibung"
            testId="magic-preview-description"
            commitOnBlur={false}
            marked={areaState(['description'])}
            values={{ description: formData.description }}
            onCommit={(d) => onChange({ description: d.description })}
            renderView={() => (
              <>
                {isHtmlEmpty(formData.description) ? (
                  <p className="magic-preview-empty">{PREVIEW_TEXT.noDescription}</p>
                ) : (
                  <RichTextView html={formData.description} />
                )}
                {notes(['description'])}
              </>
            )}
            renderEditor={({ draft, set }) => (
              <RichTextEditor
                id="magic-preview-description-input"
                value={draft.description}
                onChange={(html) => set({ description: html })}
                testId="magic-preview-description-editor"
              />
            )}
          />
        </div>

        <div className="event-details">
          <InlineEditable
            label="Datum"
            testId="magic-preview-date"
            marked={areaState([
              'date',
              'endDate',
              'recurrence',
              'recurrenceEndDate',
              'customDates',
            ])}
            values={{
              date: formData.date,
              endDate: formData.endDate,
              recurrence: formData.recurrence,
              recurrenceEndDate: formData.recurrenceEndDate,
            }}
            onCommit={(d) =>
              onChange({
                ...d,
                ...(d.recurrence === 'none' ? { recurrenceEndDate: '', customDates: [] } : {}),
              })
            }
            renderView={() => (
              <div className="detail-item">
                <Calendar size={18} className="detail-icon" aria-hidden="true" />
                <div>
                  <span className="detail-label">Datum</span>
                  <span className="detail-value detail-value--block">
                    {formData.date ? formatDate(formData.date) : PREVIEW_TEXT.noDate}
                    {formData.endDate &&
                      formData.endDate !== formData.date &&
                      ` — ${formatDate(formData.endDate, false)}`}
                  </span>
                  {recurrenceText(formData) && (
                    <span className="detail-value detail-value--block">
                      <Repeat size={14} aria-hidden="true" /> {recurrenceText(formData)}
                    </span>
                  )}
                  {notes(['date', 'endDate', 'recurrence', 'recurrenceEndDate', 'customDates'])}
                </div>
              </div>
            )}
            renderEditor={({ draft, set }) => (
              <div className="magic-preview-row">
                <Field id="magic-preview-date-input" label="Datum *">
                  <input
                    id="magic-preview-date-input"
                    type="date"
                    value={draft.date}
                    onChange={(e) => set({ date: e.target.value })}
                  />
                </Field>
                <Field id="magic-preview-end-date" label="Enddatum (mehrtägig)">
                  <input
                    id="magic-preview-end-date"
                    type="date"
                    value={draft.endDate}
                    min={draft.date}
                    onChange={(e) => set({ endDate: e.target.value })}
                  />
                </Field>
                <Field id="magic-preview-recurrence" label="Wiederholung">
                  <select
                    id="magic-preview-recurrence"
                    value={draft.recurrence}
                    onChange={(e) => set({ recurrence: e.target.value })}
                  >
                    {Object.entries(RECURRENCE_LABELS).map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                </Field>
                {draft.recurrence !== 'none' && draft.recurrence !== 'custom' && (
                  <Field id="magic-preview-recurrence-end" label="Wiederholung bis *">
                    <input
                      id="magic-preview-recurrence-end"
                      type="date"
                      value={draft.recurrenceEndDate}
                      min={draft.date}
                      onChange={(e) => set({ recurrenceEndDate: e.target.value })}
                    />
                  </Field>
                )}
              </div>
            )}
          />

          <InlineEditable
            label="Uhrzeit"
            testId="magic-preview-time"
            marked={areaState(['time', 'endTime'])}
            values={{ time: formData.time, endTime: formData.endTime }}
            onCommit={(d) => onChange(d)}
            renderView={() => (
              <div className="detail-item">
                <Clock size={18} className="detail-icon" aria-hidden="true" />
                <div>
                  <span className="detail-label">Uhrzeit</span>
                  <span className="detail-value detail-value--block">
                    {timeText || PREVIEW_TEXT.noTime}
                  </span>
                  {notes(['time', 'endTime'])}
                </div>
              </div>
            )}
            renderEditor={({ draft, set }) => (
              <div className="magic-preview-row">
                <Field id="magic-preview-time-input" label="Uhrzeit *">
                  <input
                    id="magic-preview-time-input"
                    type="time"
                    value={draft.time}
                    onChange={(e) => set({ time: e.target.value })}
                  />
                </Field>
                <Field id="magic-preview-end-time" label="Bis (optional)">
                  <input
                    id="magic-preview-end-time"
                    type="time"
                    value={draft.endTime}
                    onChange={(e) => set({ endTime: e.target.value })}
                  />
                </Field>
              </div>
            )}
          />

          <InlineEditable
            label="Ort"
            testId="magic-preview-place"
            marked={areaState(['city', 'place', 'isOnline'])}
            values={{
              city: formData.city,
              bezirk: formData.bezirk,
              placeRegionId: formData.placeRegionId,
              cityPicked: formData.cityPicked,
              place: formData.place,
              isOnline: formData.isOnline,
            }}
            onCommit={(d) => onChange(d)}
            renderView={() => (
              <div className="detail-item">
                <MapPin size={18} className="detail-icon" aria-hidden="true" />
                <div>
                  <span className="detail-label">Ort</span>
                  {formData.isOnline ? (
                    <span className="detail-value detail-value--block">Online</span>
                  ) : (
                    <>
                      {formData.place && (
                        <span className="detail-value detail-value--block">{formData.place}</span>
                      )}
                      <span className="detail-value detail-value--block">
                        {formData.city
                          ? `${formData.city} `
                          : !formData.place && PREVIEW_TEXT.noPlace}
                        <DistrictBadge district={formData.bezirk} />
                      </span>
                    </>
                  )}
                  {notes(['city', 'place', 'isOnline'])}
                </div>
              </div>
            )}
            renderEditor={({ draft, set }) => (
              <>
                {onlineAllowed && (
                  <label className="checkbox-label checkbox-label--inline">
                    <input
                      type="checkbox"
                      checked={draft.isOnline === true}
                      onChange={(e) =>
                        set(
                          e.target.checked
                            ? {
                                isOnline: true,
                                city: '',
                                bezirk: '',
                                placeRegionId: '',
                                cityPicked: false,
                              }
                            : { isOnline: false }
                        )
                      }
                    />
                    <span>Online-Event</span>
                  </label>
                )}
                {!draft.isOnline &&
                  renderCityField({
                    city: draft.city,
                    bezirk: draft.bezirk,
                    placeRegionId: draft.placeRegionId,
                    onChange: ({ city, bezirk, regionId = null, picked = false }) =>
                      set({
                        city,
                        bezirk,
                        placeRegionId: regionId || '',
                        cityPicked: picked,
                        ...(city.trim() ? { isOnline: false } : {}),
                      }),
                  })}
                {!draft.isOnline && (
                  <Field id="magic-preview-address" label="Adresse / Veranstaltungsort">
                    <input
                      id="magic-preview-address"
                      type="text"
                      value={draft.place}
                      onChange={(e) => set({ place: e.target.value })}
                    />
                  </Field>
                )}
              </>
            )}
          />

          <InlineEditable
            label="Veranstalter und Kontakt"
            testId="magic-preview-organizer"
            marked={areaState(['organizer.name', 'kontakt'])}
            values={{ organizerName: formData.organizer?.name ?? '', kontakt: formData.kontakt }}
            onCommit={(d) =>
              onChange({
                organizer: { ...formData.organizer, name: d.organizerName },
                kontakt: d.kontakt,
              })
            }
            renderView={() => (
              <div className="detail-item">
                <User size={18} className="detail-icon" aria-hidden="true" />
                <div>
                  <span className="detail-label">Veranstalter & Kontakt</span>
                  <span className="detail-value detail-value--block">
                    {formData.organizer?.name}
                    {formData.kontakt && ` (${formData.kontakt})`}
                  </span>
                  {notes(['organizer.name', 'kontakt'])}
                </div>
              </div>
            )}
            renderEditor={({ draft, set }) => (
              <div className="magic-preview-row">
                <Field id="magic-preview-organizer-input" label="Veranstalter *">
                  <input
                    id="magic-preview-organizer-input"
                    type="text"
                    value={draft.organizerName}
                    onChange={(e) => set({ organizerName: e.target.value })}
                  />
                </Field>
                <Field id="magic-preview-kontakt" label="Kontakt für Teilnehmer:innen *">
                  <input
                    id="magic-preview-kontakt"
                    type="text"
                    maxLength={KONTAKT_MAX_LENGTH}
                    value={draft.kontakt}
                    onChange={(e) => set({ kontakt: e.target.value })}
                  />
                </Field>
              </div>
            )}
          />

          <InlineEditable
            label="Anmeldung"
            testId="magic-preview-registration"
            marked={areaState(['registration'])}
            values={{ registration: formData.registration }}
            onCommit={(d) => onChange(d)}
            renderView={() => (
              <div className="detail-item">
                <ClipboardList size={18} className="detail-icon" aria-hidden="true" />
                <div>
                  <span className="detail-label">Anmeldung</span>
                  <span className="detail-value detail-value--block detail-link--break">
                    {formData.registration || 'Keine Anmeldung nötig'}
                  </span>
                  {notes(['registration'])}
                </div>
              </div>
            )}
            renderEditor={({ draft, set }) => (
              <Field id="magic-preview-registration-input" label="Anmeldung (optional)">
                <input
                  id="magic-preview-registration-input"
                  type="text"
                  maxLength={REGISTRATION_MAX_LENGTH}
                  value={draft.registration}
                  onChange={(e) => set({ registration: e.target.value })}
                />
              </Field>
            )}
          />

          <InlineEditable
            label="Webseite"
            testId="magic-preview-link"
            marked={areaState(['link'])}
            values={{ link: formData.link }}
            onCommit={(d) => onChange(d)}
            renderView={() => (
              <div className="detail-item">
                <ExternalLink size={18} className="detail-icon" aria-hidden="true" />
                <div>
                  <span className="detail-label">Webseite</span>
                  <span className="detail-value detail-value--block detail-link--break">
                    {formData.link || 'Kein Link'}
                  </span>
                  {notes(['link'])}
                </div>
              </div>
            )}
            renderEditor={({ draft, set }) => (
              <Field id="magic-preview-link-input" label="Link (optional)">
                <input
                  id="magic-preview-link-input"
                  type="text"
                  value={draft.link}
                  onChange={(e) => set({ link: e.target.value })}
                />
              </Field>
            )}
          />
        </div>
      </div>

      <div className="magic-preview-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onContinue}
          data-testid="magic-preview-continue"
        >
          {PREVIEW_TEXT.continue}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onToForm}
          data-testid="magic-preview-to-form"
        >
          {PREVIEW_TEXT.toForm}
        </button>
        <button
          type="button"
          className="magic-import-restart"
          onClick={onRestart}
          data-testid="magic-preview-restart"
        >
          {PREVIEW_TEXT.restart}
        </button>
      </div>
    </section>
  );
}
