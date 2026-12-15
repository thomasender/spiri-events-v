import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, Camera, Info, Lock, Sparkles, X } from 'lucide-react';
import { runMagicImport } from '../lib/magicImport';
import { MAX_PHOTOS, PhotoError, checkPhotoFile } from '../lib/magicImportPhotos';
import { MAX_TEXT_LENGTH } from '../utils/magicImportParse';
import { MAGIC_HINTS } from '../utils/magicImportMap';
import './MagicImportBlock.css';

// Texts of the Trello ticket "Magic Import" (828), without an AI service: the privacy note
// says what really happens. The link "Mehrere Termine auf einer Seite? Alle übernehmen" is a
// ticket of its own and left out.
export const MAGIC_IMPORT_TEXT = {
  eyebrow: 'Magic Import',
  heading: 'Steht dein Event schon irgendwo online?',
  description:
    'Füg den Link oder Beitragstext ein oder lade ein Foto von deinem Flyer hoch. Wir übernehmen die Angaben ins Formular, du prüfst nur noch.',
  label: 'Link, Beitragstext oder Foto',
  info: 'Websites, Ticketseiten, Flyer, Screenshots, Instagram, Telegram, WhatsApp',
  placeholder:
    'z.B. Link zur Ticketseite, kopierter Instagram-Beitrag oder WhatsApp-/Telegram-Nachricht',
  upload: 'Foto hochladen',
  uploadHint: 'oder Foto hierher ziehen · Screenshot mit Strg/Cmd+V einfügen',
  counter: (n) => `${n} / ${MAX_PHOTOS} Fotos`,
  button: 'Magic Import starten',
  loading: 'Angaben werden gelesen …',
  loadingPhoto: 'Foto wird gelesen …',
  privacy:
    'Links werden von unserem Server abgerufen, Fotos werden nur in deinem Browser gelesen, nichts wird gespeichert.',
  privacyLink: 'Datenschutzerklärung',
  scrollHint: 'Wenn du lieber selber ausfüllst, scrolle einfach nach unten',
  success: 'Fertig! Bitte geh das Formular kurz durch und prüf die markierten Felder.',
  restart: 'Neuen Import starten',
  guest: 'Melde dich an, um Magic Import zu nutzen',
  guestButton: 'Anmelden',
  removePhoto: 'Foto entfernen',
  photoAlt: (n) => `Hochgeladenes Foto ${n}`,
  errorEmpty: 'Füg zuerst einen Link oder Text ein oder lade ein Foto hoch.',
  errorTooMany: 'Maximal 5 Fotos auf einmal.',
  errorFormat: 'Dieses Foto können wir nicht verwenden. Bitte JPG, PNG oder HEIC bis 10 MB.',
  errorHeic:
    'Dieses HEIC-Foto kann dein Browser leider nicht öffnen. Mach bitte einen Screenshot davon oder speichere es als JPG.',
  errorLink:
    'Diesen Link können wir leider nicht öffnen. Kopier den Text des Beitrags oder mach einen Screenshot und lade ihn hoch.',
  errorPhoto:
    'Auf dem Foto konnten wir nicht genug erkennen. Versuch es mit einem schärferen Bild oder füg den Text ein.',
  errorNothing:
    'Wir konnten hier keinen Termin finden. Du kannst die Felder aber ganz normal selbst ausfüllen.',
  errorLimit:
    'Du hast gerade sehr viele Importe gestartet. Bitte füll die Felder selbst aus oder versuch es später wieder.',
  errorGeneric:
    'Das hat leider nicht geklappt. Bitte versuch es später noch einmal oder füll die Felder selbst aus.',
};

export const MAGIC_IMPORT_PRIVACY_PATH = '/datenschutz#magic-import';

function errorText(err) {
  if (err instanceof PhotoError) {
    if (err.reason === 'heic') return MAGIC_IMPORT_TEXT.errorHeic;
    if (err.reason === 'unreadable') return MAGIC_IMPORT_TEXT.errorPhoto;
    return MAGIC_IMPORT_TEXT.errorFormat;
  }
  const code = String(err?.code ?? '');
  if (code.endsWith('resource-exhausted')) return MAGIC_IMPORT_TEXT.errorLimit;
  if (code.endsWith('unauthenticated')) return MAGIC_IMPORT_TEXT.guest;
  return MAGIC_IMPORT_TEXT.errorGeneric;
}

function imageFiles(dataTransfer) {
  return Array.from(dataTransfer?.files ?? []).filter(
    (f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name)
  );
}

/**
 * What the import left at one field: "Automatisch übernommen, bitte prüfen" (gold),
 * "Nicht in der Quelle gefunden, bitte ergänzen" (error colour), an extra hint, and a
 * suggestion "Gefunden: … · Übernehmen" for a field that was already filled in.
 */
export function MagicFieldNote({ state, hint, suggestion, onAccept, testId }) {
  if (!state && !hint && !suggestion) return null;
  return (
    <>
      {state && (
        <span
          className={`magic-field-note${state === 'missing' ? ' magic-field-note--missing' : ''}`}
          data-testid={testId ? `${testId}-${state}` : undefined}
        >
          {state === 'missing' ? MAGIC_HINTS.missing : MAGIC_HINTS.filled}
          {hint ? ` ${hint}` : ''}
        </span>
      )}
      {suggestion && (
        <span
          className="magic-suggestion"
          data-testid={testId ? `${testId}-suggestion` : undefined}
        >
          Gefunden: {suggestion.label} ·{' '}
          <button type="button" onClick={onAccept}>
            Übernehmen
          </button>
        </span>
      )}
    </>
  );
}

/**
 * "Magic Import" above step 1 of the event wizard (new events only, docs/magic-import.md).
 * A signed-in person pastes a link or text and / or adds up to 5 photos; the result goes to
 * `onImport(result)`, which fills the form and returns true when it took over anything.
 * Guests see the block with a login button (`onLogin`). After an import the wizard shows
 * only the one-line success bar (`collapsed`) with "Neuen Import starten" (`onRestart`).
 */
export default function MagicImportBlock({
  isGuest = false,
  collapsed = false,
  onImport,
  onRestart,
  onLogin,
  runImport = runMagicImport,
}) {
  const inputId = useId();
  const fileId = useId();
  const statusId = useId();
  const [input, setInput] = useState('');
  const [photos, setPhotos] = useState([]); // [{ id, file, url }]
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef(null);
  const nextId = useRef(1);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Thumbnails are object URLs: freed when removed and when the block goes away.
  useEffect(
    () => () => {
      for (const p of photosRef.current) URL.revokeObjectURL(p.url);
    },
    []
  );

  const reset = () => {
    for (const p of photos) URL.revokeObjectURL(p.url);
    setPhotos([]);
    setInput('');
    setError('');
  };

  if (collapsed) {
    return (
      <div className="magic-import-success" role="status" data-testid="magic-import-success">
        <Sparkles size={18} aria-hidden="true" />
        <span>
          {MAGIC_IMPORT_TEXT.success} ·{' '}
          <button
            type="button"
            className="magic-import-restart"
            onClick={() => {
              reset();
              onRestart?.();
            }}
            data-testid="magic-import-restart"
          >
            {MAGIC_IMPORT_TEXT.restart}
          </button>
        </span>
      </div>
    );
  }

  const addFiles = (files) => {
    if (!files.length) return;
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0 || files.length > room) setError(MAGIC_IMPORT_TEXT.errorTooMany);
    else setError('');
    const added = [];
    for (const file of files.slice(0, Math.max(room, 0))) {
      try {
        checkPhotoFile(file);
      } catch {
        setError(MAGIC_IMPORT_TEXT.errorFormat);
        continue;
      }
      added.push({ id: nextId.current++, file, url: URL.createObjectURL(file) });
    }
    if (added.length) setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
  };

  const removePhoto = (id) => {
    setPhotos((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((p) => p.id !== id);
    });
    setError('');
  };

  const start = async () => {
    if (loading) return;
    if (!input.trim() && photos.length === 0) {
      setError(MAGIC_IMPORT_TEXT.errorEmpty);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const result = await runImport({ input, photos: photos.map((p) => p.file) });
      if (result?.status === 'link-unreadable') setError(MAGIC_IMPORT_TEXT.errorLink);
      else if (result?.status === 'photo-unreadable') setError(MAGIC_IMPORT_TEXT.errorPhoto);
      else if (result?.status !== 'ok' || !(await onImport?.(result))) {
        setError(MAGIC_IMPORT_TEXT.errorNothing);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const hasInput = input.trim().length > 0 || photos.length > 0;
  const loadingText = photos.length ? MAGIC_IMPORT_TEXT.loadingPhoto : MAGIC_IMPORT_TEXT.loading;

  return (
    <section
      className="magic-import"
      aria-labelledby={`${inputId}-heading`}
      data-testid="magic-import-block"
    >
      <p className="magic-import-eyebrow">
        <Sparkles size={14} aria-hidden="true" />
        {MAGIC_IMPORT_TEXT.eyebrow}
      </p>
      <h2 className="magic-import-heading" id={`${inputId}-heading`}>
        {MAGIC_IMPORT_TEXT.heading}
      </h2>
      <p className="magic-import-description">{MAGIC_IMPORT_TEXT.description}</p>

      {isGuest ? (
        <div className="magic-import-guest" data-testid="magic-import-guest">
          <p>{MAGIC_IMPORT_TEXT.guest}</p>
          <button type="button" className="btn btn-secondary" onClick={onLogin}>
            {MAGIC_IMPORT_TEXT.guestButton}
          </button>
        </div>
      ) : (
        <>
          <div className="input-label-row">
            <label htmlFor={inputId}>{MAGIC_IMPORT_TEXT.label}</label>
            <span className="input-info">
              <Info size={14} aria-hidden="true" />
              <span>{MAGIC_IMPORT_TEXT.info}</span>
            </span>
          </div>
          <div
            className={`magic-import-field${dragging ? ' magic-import-field--drag' : ''}`}
            data-testid="magic-import-field"
            onDragOver={(e) => {
              if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
            }}
            onDrop={(e) => {
              const files = imageFiles(e.dataTransfer);
              setDragging(false);
              if (!files.length && !e.dataTransfer?.files?.length) return;
              e.preventDefault();
              if (!files.length) setError(MAGIC_IMPORT_TEXT.errorFormat);
              addFiles(files);
            }}
          >
            <textarea
              id={inputId}
              className="magic-import-input"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (error) setError('');
              }}
              onPaste={(e) => {
                // A pasted screenshot becomes a photo, not text.
                const files = imageFiles(e.clipboardData);
                if (!files.length) return;
                e.preventDefault();
                addFiles(files);
              }}
              placeholder={MAGIC_IMPORT_TEXT.placeholder}
              maxLength={MAX_TEXT_LENGTH}
              rows={4}
              disabled={loading}
              aria-describedby={statusId}
              aria-invalid={error ? true : undefined}
              data-testid="magic-import-input"
            />
            {photos.length > 0 && (
              <ul className="magic-import-thumbs" data-testid="magic-import-thumbs">
                {photos.map((photo, i) => (
                  <li key={photo.id} className="magic-import-thumb">
                    <img src={photo.url} alt={MAGIC_IMPORT_TEXT.photoAlt(i + 1)} />
                    <button
                      type="button"
                      className="magic-import-thumb-remove"
                      onClick={() => removePhoto(photo.id)}
                      aria-label={MAGIC_IMPORT_TEXT.removePhoto}
                      disabled={loading}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="magic-import-upload">
              {/* Visually hidden but focusable: Tab reaches it, Enter / Space opens the picker. */}
              <input
                ref={fileRef}
                id={fileId}
                type="file"
                accept="image/*,.heic,.heif"
                multiple
                className="magic-import-file"
                disabled={loading}
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  e.target.value = '';
                }}
                data-testid="magic-import-file"
              />
              <label htmlFor={fileId} className="btn btn-secondary btn-sm magic-import-upload-btn">
                <Camera size={16} aria-hidden="true" />
                <span>{MAGIC_IMPORT_TEXT.upload}</span>
              </label>
              <span className="magic-import-upload-hint">{MAGIC_IMPORT_TEXT.uploadHint}</span>
              <span className="magic-import-counter" data-testid="magic-import-counter">
                {MAGIC_IMPORT_TEXT.counter(photos.length)}
              </span>
            </div>
          </div>
          <button
            type="button"
            className={`magic-import-button ${hasInput && !loading ? 'magic-import-button--shine' : ''}`}
            onClick={start}
            disabled={loading}
            aria-busy={loading || undefined}
            data-testid="magic-import-start"
          >
            <Sparkles size={22} aria-hidden="true" />
            <span>{loading ? loadingText : MAGIC_IMPORT_TEXT.button}</span>
          </button>
          <div id={statusId} aria-live="polite" className="magic-import-status">
            {loading && <span className="magic-import-sr-only">{loadingText}</span>}
            {error && (
              <p className="error-text" role="alert" data-testid="magic-import-error">
                {error}
              </p>
            )}
          </div>
          <p className="magic-import-privacy">
            <Lock size={14} aria-hidden="true" />
            <span>
              {MAGIC_IMPORT_TEXT.privacy}{' '}
              <a href={MAGIC_IMPORT_PRIVACY_PATH} target="_blank" rel="noopener noreferrer">
                {MAGIC_IMPORT_TEXT.privacyLink}
              </a>
              .
            </span>
          </p>
        </>
      )}

      <p className="magic-import-scroll-hint">
        <ArrowDown size={14} aria-hidden="true" />
        <span>{MAGIC_IMPORT_TEXT.scrollHint}</span>
      </p>
    </section>
  );
}
