import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { X, Smartphone } from 'lucide-react';
import { EVENTS, trackEvent } from '../lib/analytics';
import { usePwaInstall, PWA_POPUP_DELAY_MS, isIOSDevice } from '../hooks/usePwaInstall';
import { useRegionTexts } from '../hooks/useRegionTexts';
import { useWelcomePending } from '../hooks/useWelcomePending';
import './PwaInstallPrompt.css';

// Custom event the Footer (and any other caller) dispatches to ask the popup
// to open. `detail.mode` picks which UI to render; the only value used today
// is `'ios'` (manual Share-menu steps), letting the footer link re-open the
// dialog after a previous dismissal. The auto-timer below opens the dialog on
// its own when the user has been engaged long enough — non-iOS in 'native'
// mode, iOS in 'ios' mode.
export const PWA_OPEN_REQUEST_EVENT = 'pwa-install-open-requested';

// PwaInstallPrompt
//
// Mobile-only bottom-sheet that surfaces the install affordance after the
// user has spent some engaged time on the site. Designed for modern PWA UX
// (15 s delay, resets on route change, single ask per device):
//
//   - Non-iOS: after `PWA_POPUP_DELAY_MS` of engaged browsing on a fresh
//     route, we open the popup with the native install CTA. The browser fires
//     `beforeinstallprompt`, we capture it in usePwaInstall and replay it
//     from the "Installieren" button.
//   - iOS Safari never fires that event, but the same timer still opens the
//     popup — it just renders the manual Share-menu steps instead of an
//     install button. The "App installieren" footer link also dispatches
//     PWA_OPEN_REQUEST_EVENT to re-open the dialog on demand.
//   - Once the user installs, the `appinstalled` event flips a localStorage
//     flag and the popup never reappears.
//   - Once the user dismisses, the same flag is set so we don't bug them
//     again. The footer link stays so they can install later.
//   - The timer resets on every route change — this is the engagement signal
//     the user implicitly gives by navigating, and matches what most modern
//     PWAs (Twitter, Starbucks, Pinterest) do.
//
// Mounted once near the top of the React tree (App.jsx), alongside the other
// global chrome components (SeedBootstrap, ThemeApplier).
export default function PwaInstallPrompt() {
  const { siteName } = useRegionTexts();
  const location = useLocation();
  const {
    installAvailable,
    pref,
    isStandalone,
    isMobileViewport: mobileViewport,
    requestInstall,
    dismissPermanently,
  } = usePwaInstall();
  const isIOS = isIOSDevice();
  // The timer only starts once the "Wo suchst du?" welcome dialog is out of the way.
  const welcomePending = useWelcomePending();
  const [open, setOpen] = useState(false);
  // Which UI to render when open. 'native' = the installable-prompt flow.
  // 'ios' = the manual Share-menu steps for iOS Safari.
  const [mode, setMode] = useState(null);
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);

  // Shared base conditions for any auto-popup: mobile, not running the
  // installed app, not already dismissed or accepted.
  const baseEligible =
    mobileViewport && !isStandalone && pref !== 'accepted' && pref !== 'dismissed';
  // Auto-popup eligible when the base conditions hold and we have something
  // to show: iOS uses the manual steps, everyone else needs the captured
  // beforeinstallprompt event that backs the native install button.
  const autoPopupEligible = baseEligible && !welcomePending && (isIOS || installAvailable);

  const closePopup = useCallback(() => {
    setOpen(false);
    setMode(null);
  }, []);

  const handleDismiss = useCallback(() => {
    trackEvent(EVENTS.PWA_INSTALL_PROMPT, { result: 'dismissed' });
    closePopup();
    dismissPermanently();
  }, [closePopup, dismissPermanently]);

  const handleInstall = useCallback(async () => {
    closePopup();
    const choice = await requestInstall();
    trackEvent(EVENTS.PWA_INSTALL_PROMPT, {
      result: choice?.outcome === 'accepted' ? 'accepted' : choice?.outcome || 'dismissed',
    });
    if (choice?.outcome === 'unavailable') {
      // The browser-native prompt was lost between capture and click (tab
      // suspended, another component consumed it, etc.). Fall back to the
      // dismissed state so we don't re-pop immediately.
      dismissPermanently();
    }
  }, [requestInstall, dismissPermanently, closePopup]);

  // External trigger: the footer "App installieren" link dispatches this so
  // users can re-open the dialog after dismissing it. The auto-timer handles
  // first-time prompts on its own.
  useEffect(() => {
    const onOpenRequested = (event) => {
      if (event.detail?.mode === 'ios') {
        setMode('ios');
        setOpen(true);
      }
    };
    window.addEventListener(PWA_OPEN_REQUEST_EVENT, onOpenRequested);
    return () => window.removeEventListener(PWA_OPEN_REQUEST_EVENT, onOpenRequested);
  }, []);

  // Reset the delay on every route change. Resolving an engaged user from
  // a fresh route is the right time to ask — they're clearly browsing, not
  // bouncing. The effect dependency on autoPopupEligible ensures we don't
  // queue a timer once the user has accepted, dismissed or left mobile
  // viewport, and the isIOS dependency picks the right UI mode.
  useEffect(() => {
    if (!autoPopupEligible) return undefined;

    const timer = window.setTimeout(() => {
      setMode(isIOS ? 'ios' : 'native');
      setOpen(true);
    }, PWA_POPUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [location.pathname, autoPopupEligible, isIOS]);

  // Close the native popup if eligibility flips to false mid-display (e.g.
  // the user accepts via the footer link). iOS mode is user-driven and stays
  // open until dismissed.
  useEffect(() => {
    if (!autoPopupEligible && open && mode === 'native') {
      closePopup();
    }
  }, [autoPopupEligible, open, mode, closePopup]);

  // Report each time the prompt is shown.
  const isOpen = open;
  useEffect(() => {
    if (isOpen) trackEvent(EVENTS.PWA_INSTALL_PROMPT, { result: 'shown' });
  }, [isOpen]);

  // Focus management: remember what had focus before we opened, jump focus
  // into the close button on open, restore on close. Without this, the
  // dialog swallows keyboard focus on mobile talkback / switch control.
  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement;
    closeButtonRef.current?.focus();

    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleDismiss();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const previous = previousFocusRef.current;
      if (previous && typeof previous.focus === 'function') previous.focus();
    };
  }, [open, handleDismiss]);

  if (!open) return null;

  return (
    <div
      className="pwa-install-overlay"
      role="presentation"
      onClick={handleDismiss}
      data-testid="pwa-install-overlay"
    >
      <div
        className="pwa-install-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
        aria-describedby="pwa-install-description"
        onClick={(event) => event.stopPropagation()}
        data-testid="pwa-install-sheet"
        data-mode={mode}
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="pwa-install-close"
          aria-label="Schließen"
          onClick={handleDismiss}
          data-testid="pwa-install-close"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <div className="pwa-install-icon" aria-hidden="true">
          <Smartphone size={28} />
        </div>
        <h2 id="pwa-install-title" className="pwa-install-title">
          {mode === 'ios' ? 'App auf dem iPhone installieren' : 'tribe als App installieren'}
        </h2>
        {mode === 'ios' ? (
          <IosInstallInstructions descriptionId="pwa-install-description" />
        ) : (
          <>
            <p id="pwa-install-description" className="pwa-install-description">
              Mit der App hast du {siteName} immer griffbereit — auch ohne Browser zu öffnen.
              Schneller Zugriff direkt vom Startbildschirm.
            </p>
            <div className="pwa-install-actions">
              <button
                type="button"
                className="btn btn-primary pwa-install-install"
                onClick={handleInstall}
                data-testid="pwa-install-install"
              >
                Installieren
              </button>
              <button
                type="button"
                className="pwa-install-later"
                onClick={handleDismiss}
                data-testid="pwa-install-later"
              >
                Nicht jetzt
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function IosInstallInstructions({ descriptionId }) {
  return (
    <>
      <p id={descriptionId} className="pwa-install-description">
        So fügst du tribe zu deinem Startbildschirm hinzu:
      </p>
      <ol className="pwa-install-ios-steps" data-testid="pwa-install-ios-steps">
        <li>
          Tippe unten in Safari auf das <strong>Teilen-Symbol</strong> (Quadrat mit Pfeil nach
          oben).
        </li>
        <li>
          Scrolle nach unten und wähle <strong>„Zum Home-Bildschirm“</strong>.
        </li>
        <li>
          Bestätige mit <strong>„Hinzufügen“</strong>. tribe erscheint dann als App-Icon auf deinem
          Startbildschirm.
        </li>
      </ol>
    </>
  );
}
