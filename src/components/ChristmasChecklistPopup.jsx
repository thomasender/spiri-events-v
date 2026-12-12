import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { useRegion } from '../hooks/useRegion';
import { useWelcomePending } from '../hooks/useWelcomePending';
import { CHRISTMAS_PATH } from '../lib/christmasPage';
import { isExcludedPath } from '../lib/donationPopup';
import {
  CHECKLIST_FACTS,
  CHECKLIST_ITEMS,
  CHECKLIST_PREVIEW_PARAM,
  CHECKLIST_STORAGE_KEY,
  isChecklistActive,
  nextChecklistState,
  parseChecklistState,
  shouldShowChecklist,
} from '../lib/christmasChecklist';
import './ChristmasChecklistPopup.css';

const SHOW_DELAY_MS = 1500;

function readState() {
  try {
    return parseChecklistState(window.localStorage.getItem(CHECKLIST_STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeState(state) {
  try {
    window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* Speicher gesperrt: dann eben ohne Merken */
  }
}

// Zeigt allen Besuchern (eingeloggt oder nicht) bis Sonntag 14 Uhr die Mitbringliste der
// Weihnachtsfeier: höchstens 3 Mal pro Tag, mindestens 30 Minuten Abstand.
// `?mitbringliste=1` zeigt sie zur Vorschau immer.
export default function ChristmasChecklistPopup() {
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  const welcomePending = useWelcomePending();
  const { regionChooserOpen } = useRegion();
  const closeButtonRef = useRef(null);

  const preview = new URLSearchParams(search).get(CHECKLIST_PREVIEW_PARAM) === '1';
  const eligible = pathname !== CHRISTMAS_PATH && !isExcludedPath(pathname);

  useEffect(() => {
    // Erst nach dem Willkommensdialog („Wo suchst du?“), damit sich nichts überlagert.
    if (open || closed || !eligible || welcomePending || regionChooserOpen) return undefined;
    if (preview) {
      setOpen(true);
      return undefined;
    }
    if (!isChecklistActive()) return undefined;
    const timer = window.setTimeout(() => {
      const now = Date.now();
      const state = readState();
      if (!shouldShowChecklist(state, now)) return;
      writeState(nextChecklistState(state, now));
      setOpen(true);
    }, SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [eligible, open, closed, preview, pathname, welcomePending, regionChooserOpen]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    closeButtonRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setClosed(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previous && typeof previous.focus === 'function') previous.focus();
    };
  }, [open]);

  if (!open) return null;

  const close = () => {
    setOpen(false);
    setClosed(true);
  };

  return (
    <div
      className="xmas-cpop-overlay"
      role="presentation"
      onClick={close}
      data-testid="xmas-cpop-overlay"
    >
      <div
        className="xmas-cpop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="xmas-cpop-title"
        onClick={(event) => event.stopPropagation()}
        data-testid="xmas-cpop"
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="xmas-cpop-close"
          aria-label="Schließen"
          onClick={close}
          data-testid="xmas-cpop-close"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <h2 id="xmas-cpop-title" className="xmas-cpop-title">
          Dein Tribe Weihnachtsfeier
        </h2>
        <p className="xmas-cpop-lead">
          <strong>Wir sehen uns bald</strong>
          <br />
          und freuen uns sehr auf dich!
        </p>
        <div className="xmas-cpop-facts">
          <strong>{CHECKLIST_FACTS.date}</strong>
          <span>{CHECKLIST_FACTS.place}</span>
          <span>{CHECKLIST_FACTS.address}</span>
        </div>
        <p className="xmas-cpop-intro">
          <strong>Für den Überblick findest du hier noch einmal deine Mitbringliste.</strong>
        </p>
        <ul className="xmas-cpop-items" data-testid="xmas-cpop-items">
          {CHECKLIST_ITEMS.map((item) => (
            <li key={item.text}>
              <span className="xmas-cpop-box" aria-hidden="true" />
              <span>
                {item.text}
                {item.note && <small>{item.note}</small>}
              </span>
            </li>
          ))}
        </ul>
        <p className="xmas-cpop-sign">Alles Liebe, dein Tribe Team</p>
        <div className="xmas-cpop-actions">
          <Link to={CHRISTMAS_PATH} className="xmas-cpop-more" onClick={close}>
            Alle Infos zur Feier
          </Link>
          <button type="button" className="btn btn-primary" onClick={close}>
            Alles klar
          </button>
        </div>
      </div>
    </div>
  );
}
