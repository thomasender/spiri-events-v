import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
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
  const closeButtonRef = useRef(null);

  const preview = new URLSearchParams(search).get(CHECKLIST_PREVIEW_PARAM) === '1';
  const eligible = pathname !== CHRISTMAS_PATH && !isExcludedPath(pathname);

  useEffect(() => {
    if (open || closed || !eligible) return undefined;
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
  }, [eligible, open, closed, preview, pathname]);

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
      className="xmas-check-overlay"
      role="presentation"
      onClick={close}
      data-testid="xmas-check-overlay"
    >
      <div
        className="xmas-check"
        role="dialog"
        aria-modal="true"
        aria-labelledby="xmas-check-title"
        onClick={(event) => event.stopPropagation()}
        data-testid="xmas-check"
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="xmas-check-close"
          aria-label="Schließen"
          onClick={close}
          data-testid="xmas-check-close"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <h2 id="xmas-check-title" className="xmas-check-title">
          Dein Tribe Weihnachtsfeier
        </h2>
        <p className="xmas-check-lead">
          <strong>Wir sehen uns am Sonntag</strong>
          <br />
          und freuen uns sehr auf dich!
        </p>
        <div className="xmas-check-facts">
          <strong>{CHECKLIST_FACTS.date}</strong>
          <span>{CHECKLIST_FACTS.place}</span>
          <span>{CHECKLIST_FACTS.address}</span>
        </div>
        <p className="xmas-check-intro">
          <strong>Für den Überblick findest du hier noch einmal deine Mitbringliste.</strong>
        </p>
        <ul className="xmas-check-list" data-testid="xmas-check-list">
          {CHECKLIST_ITEMS.map((item) => (
            <li key={item.text}>
              <span className="xmas-check-box" aria-hidden="true" />
              <span>
                {item.text}
                {item.note && <small>{item.note}</small>}
              </span>
            </li>
          ))}
        </ul>
        <p className="xmas-check-sign">Alles Liebe, dein Tribe Team</p>
        <div className="xmas-check-actions">
          <Link to={CHRISTMAS_PATH} className="xmas-check-more" onClick={close}>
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
