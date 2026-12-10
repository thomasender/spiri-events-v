import { useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { shouldShowWelcome, welcomeHostname } from '../utils/welcomeDialog';

// Shared "welcome dialog is in the way" signal (Trello YD97a9NL): the install-app and donation
// pop-ups start their timers only after the "Wo suchst du?" dialog was closed or submitted.
// CalendarPage reports the dialog's open state; before it has opened (page still loading) the
// first-visit rule itself counts as pending. Without a welcome dialog nothing is pending.
let dialogOpen = false;
let version = 0;
const listeners = new Set();

export function setWelcomeDialogOpen(open) {
  if (dialogOpen === open) return;
  dialogOpen = open;
  version += 1;
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const getVersion = () => version;

/** True while the welcome dialog is open or still due on this page. */
export function useWelcomePending() {
  const { pathname } = useLocation();
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return dialogOpen || shouldShowWelcome(welcomeHostname(), pathname);
}
