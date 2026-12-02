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

export const SCROLL_STORAGE_PREFIX = 'scrollpos:';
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

export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation();
  const navigationType = useNavigationType();
  const keyRef = useRef(key);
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
    keyRef.current = key;
  }, [key]);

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
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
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
      window.scrollTo({ top: saved, left: 0, behavior: 'auto' });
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
