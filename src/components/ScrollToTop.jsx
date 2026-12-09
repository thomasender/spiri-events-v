import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Scroll handling on client-side navigation:
//
// - New navigations (PUSH / REPLACE) start at the top of the new page instead of
//   keeping the previous page's offset (notably on mobile).
// - Back / forward (POP) restores the position the user had on that history
//   entry, e.g. the calendar list after looking at an event. The position is
//   saved per history entry (location.key) in sessionStorage. Because the
//   calendar renders its events asynchronously, the page may be too short at
//   first; restoring is retried until the page is tall enough, the user starts
//   scrolling themselves, or RESTORE_TIMEOUT_MS has passed.
// - Hash navigations (e.g. `#event-messages`) are left to the page itself so
//   in-page anchors continue to work.
// - All these jumps are instant. `html { scroll-behavior: smooth }` would turn
//   them into animations, which WebKit (Safari, every iOS browser) restarts on
//   each retry and never finishes, so it stopped short of the saved position.
// - For each new entry the path it was opened from is remembered, so an in-app
//   "Zurück" link can go back in history (and get its position restored)
//   instead of opening that page anew at the top (see `isPreviousPath`).

export const SCROLL_STORAGE_PREFIX = 'scrollpos:';
const FROM_STORAGE_PREFIX = 'scrollfrom:';
export const RESTORE_TIMEOUT_MS = 5000;
const RETRY_INTERVAL_MS = 50;
// Any of these means the user scrolls on their own: stop restoring.
const USER_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];

function readSaved(key) {
  try {
    const raw = window.sessionStorage.getItem(SCROLL_STORAGE_PREFIX + key);
    if (raw == null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function writeSaved(key, value) {
  try {
    window.sessionStorage.setItem(SCROLL_STORAGE_PREFIX + key, String(Math.round(value)));
  } catch {
    // sessionStorage unavailable (private mode, quota): nothing to restore later.
  }
}

function jumpTo(top) {
  const root = document.documentElement;
  const previous = root.style.scrollBehavior;
  root.style.scrollBehavior = 'auto';
  window.scrollTo({ top, left: 0, behavior: 'auto' });
  root.style.scrollBehavior = previous;
}

// True when the history entry `location` was opened from (in this app) is
// `path` (pathname + search), i.e. navigate(-1) leads back to `path`.
export function isPreviousPath(location, path) {
  if (!location || location.key === 'default') return false;
  try {
    return window.sessionStorage.getItem(FROM_STORAGE_PREFIX + location.key) === path;
  } catch {
    return false;
  }
}

export default function ScrollToTop() {
  const { pathname, search, hash, key } = useLocation();
  const navigationType = useNavigationType();
  const keyRef = useRef(key);
  const pathRef = useRef(pathname + search);
  const restoringRef = useRef(false);

  // Take over from the browser: its own restoration runs before our async
  // content exists and then fights with ours.
  useEffect(() => {
    if (!('scrollRestoration' in window.history)) return undefined;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  // Point saves at the new entry synchronously after commit, before any
  // scroll event caused by the page change can fire.
  useLayoutEffect(() => {
    if (key === keyRef.current) return;
    keyRef.current = key;
    if (navigationType === 'PUSH') {
      try {
        window.sessionStorage.setItem(FROM_STORAGE_PREFIX + key, pathRef.current);
      } catch {
        // sessionStorage unavailable: in-app back links simply open the page anew.
      }
    }
  }, [key, navigationType]);

  useLayoutEffect(() => {
    pathRef.current = pathname + search;
  }, [pathname, search]);

  useEffect(() => {
    const onScroll = () => {
      if (restoringRef.current) return;
      writeSaved(keyRef.current, window.scrollY);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (hash) return undefined;

    const saved = navigationType === 'POP' ? readSaved(key) : null;
    if (saved == null || saved <= 0) {
      jumpTo(0);
      return undefined;
    }

    restoringRef.current = true;
    const startedAt = Date.now();
    let timer = null;

    const stop = () => {
      restoringRef.current = false;
      if (timer != null) window.clearTimeout(timer);
      timer = null;
      USER_EVENTS.forEach((type) => window.removeEventListener(type, stop));
    };

    const attempt = () => {
      timer = null;
      jumpTo(saved);
      if (Math.abs(window.scrollY - saved) <= 1 || Date.now() - startedAt >= RESTORE_TIMEOUT_MS) {
        stop();
        return;
      }
      timer = window.setTimeout(attempt, RETRY_INTERVAL_MS);
    };

    USER_EVENTS.forEach((type) => window.addEventListener(type, stop, { passive: true }));
    attempt();
    return stop;
  }, [pathname, hash, key, navigationType]);

  return null;
}
