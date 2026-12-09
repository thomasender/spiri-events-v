import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePwaInstall, isIOSDevice } from '../hooks/usePwaInstall';
import { PWA_OPEN_REQUEST_EVENT } from './PwaInstallPrompt';
import { requestConsentBanner } from '../lib/analyticsConsent';
import { COPYRIGHT_NOTICE } from '../config/brand';
import { useAboutPath } from '../hooks/useRegion';
import DonateLink from './DonateLink';
import { RegionPickButton } from './RegionSwitcher';
import { isWelcomeHost, welcomeHostname } from '../utils/welcomeDialog';
import './Footer.css';

export default function Footer() {
  const { installAvailable, isStandalone, isMobileViewport, requestInstall } = usePwaInstall();
  const isIOS = isIOSDevice();
  // The page's own region / combined view (on Impressum / Datenschutz the one the
  // visitor came from) decides; a coming-soon region is not the context region, so
  // `regionId` alone would fall back to the default. Unchanged `/ueber-uns` while
  // Vorarlberg is the only active region; combined views use it too.
  const aboutPath = useAboutPath();
  const navigate = useNavigate();
  // "Interessen ändern" opens the welcome pop-up again: deintribe only, and only once the page
  // runs in the browser (the prerendered HTML stays as it is).
  const [welcomeHost, setWelcomeHost] = useState(false);
  useEffect(() => {
    setWelcomeHost(isWelcomeHost(welcomeHostname()));
  }, []);

  // The link is removed from the DOM (not just visually hidden) on desktop
  // and on standalone runs. On desktop, Chrome shows its own install UI and
  // iOS users on desktop Safari can't install at all — neither path leads
  // somewhere useful for our footer link to point.
  const showInstallLink = !isStandalone && isMobileViewport;

  const handleInstallClick = (event) => {
    // If we have a captured beforeinstallprompt event, fire the native prompt
    // and let the browser handle the rest. Otherwise (iOS, or the event was
    // already consumed), open the popup dialog with the iOS Share-menu
    // instructions — on non-iOS without an installable prompt yet, we let
    // the auto-popup timer handle the ask instead of showing the iOS steps
    // to a non-iOS user.
    if (installAvailable) {
      event.preventDefault();
      requestInstall();
      return;
    }
    if (isIOS) {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent(PWA_OPEN_REQUEST_EVENT, { detail: { mode: 'ios' } }));
    }
  };

  return (
    <footer className="footer">
      <div className="footer-container">
        {/* Last in the DOM so it ends the phone layout; on wider screens CSS puts it first. */}
        <nav className="footer-nav" aria-label="Footer-Navigation">
          <DonateLink className="footer-donate-link" testId="footer-donate-link" />
          <div className="footer-group footer-group--main">
            <Link to={aboutPath}>Über uns</Link>
            {/* Everyone, whatever the role (visitors also have it in the header). */}
            <RegionPickButton className="region-pick-button--footer" testId="footer-region-pick" />
            <Link to="/faq">FAQ</Link>
            {welcomeHost && (
              <button
                type="button"
                className="footer-cookie-link"
                onClick={() => navigate('/', { state: { openWelcome: true } })}
                aria-haspopup="dialog"
                data-testid="footer-welcome-link"
              >
                Interessen ändern
              </button>
            )}
          </div>
          <span className="footer-divider" aria-hidden="true" />
          {showInstallLink && (
            <button
              type="button"
              className="footer-install-link"
              onClick={handleInstallClick}
              aria-haspopup="dialog"
              data-testid="footer-install-link"
            >
              App installieren
            </button>
          )}
          <div className="footer-group footer-group--legal">
            <div className="footer-group-row">
              <Link to="/impressum">Impressum</Link>
              <Link to="/datenschutz">Datenschutz</Link>
            </div>
            <div className="footer-group-row">
              <Link to="/nutzungsbedingungen">Nutzungsbedingungen</Link>
              <button
                type="button"
                className="footer-cookie-link"
                onClick={requestConsentBanner}
                data-testid="footer-cookie-settings"
              >
                Cookie-Einstellungen
              </button>
            </div>
          </div>
        </nav>
        <span className="footer-copy">{COPYRIGHT_NOTICE}</span>
      </div>
    </footer>
  );
}
