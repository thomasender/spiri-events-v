import { Suspense, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { useAuth } from './hooks/useAuth';
import AppCheckBanner from './components/AppCheckBanner';
import NetworkBanner from './components/NetworkBanner';
import ProfileOnboardingGate from './components/ProfileOnboardingGate';
import Header from './components/Header';
import Footer from './components/Footer';
import CalendarPage from './pages/CalendarPage';
import './lazyPageStyles/beforeEventDetail';
import EventDetailPage from './pages/EventDetailPage';
import './lazyPageStyles/afterEventDetail';
import FeedbackButton from './components/FeedbackButton';
import CreateEventFab from './components/CreateEventFab';
import SeedBootstrap from './components/SeedBootstrap';
import ThemeApplier from './components/ThemeApplier';
import LayoutApplier from './components/LayoutApplier';
import DesignModeLauncher from './components/design/DesignModeLauncher';
import ScrollToTop from './components/ScrollToTop';
import WinterTheme from './components/WinterTheme';
import ChristmasFab from './components/ChristmasFab';
import ChristmasFlyerPopup from './components/ChristmasFlyerPopup';
import ErrorBoundary from './components/ErrorBoundary';
import ErrorPage from './pages/ErrorPage';
import NoAccess from './components/NoAccess';
import RegionProvider from './components/RegionProvider';
import RegionChooser from './components/RegionChooser';
import PlaceSelectionSync from './components/PlaceSelectionSync';
import PushTokenRefresh from './components/PushTokenRefresh';
import {
  RegionAboutRoute,
  RegionDirectoryRoute,
  RegionOrProfileRoute,
} from './components/RegionRoutes';
import RegionsPage from './pages/RegionsPage';
import PwaInstallPrompt from './components/PwaInstallPrompt';
import DonationPopup from './components/DonationPopup';
import CookieConsent from './components/CookieConsent';
import OnlineStatusBeacon from './components/OnlineStatusBeacon';
import OutboundLinkTracker from './components/OutboundLinkTracker';
import { setAnalyticsAdminUser, setAnalyticsRegion, trackPageView } from './lib/analytics';
import { analyticsRegionLabel } from './lib/analyticsEvents';
import { useRegion } from './hooks/useRegion';
import { CONSENT_CHANGE_EVENT, readConsent } from './lib/analyticsConsent';
import lazyWithReload from './lib/lazyWithReload';

// Landing pages (calendar, event detail) stay in the main bundle; everything
// else loads on demand so the first visit downloads less JavaScript.
const LoginPage = lazyWithReload(() => import('./pages/LoginPage'));
const AdminPage = lazyWithReload(() => import('./pages/AdminPage'));
const EventFormPage = lazyWithReload(() => import('./pages/EventFormPage'));
const LegalPage = lazyWithReload(() => import('./pages/LegalPage'));
const ProfilePage = lazyWithReload(() => import('./pages/ProfilePage'));
const ThemeEditorPage = lazyWithReload(() => import('./pages/ThemeEditorPage'));
const PublicProfilePage = lazyWithReload(() => import('./pages/PublicProfilePage'));
const AboutPage = lazyWithReload(() => import('./pages/AboutPage'));
const FaqPage = lazyWithReload(() => import('./pages/FaqPage'));
const DirectoryPage = lazyWithReload(() => import('./pages/DirectoryPage'));
const FavoritesPage = lazyWithReload(() => import('./pages/FavoritesPage'));
const SpendenPage = lazyWithReload(() => import('./pages/SpendenPage'));
const SpendenDankePage = lazyWithReload(() => import('./pages/SpendenDankePage'));
const AuthActionPage = lazyWithReload(() => import('./pages/AuthActionPage'));
const ChatPage = lazyWithReload(() => import('./pages/ChatPage'));
const MessengerPage = lazyWithReload(() => import('./pages/MessengerPage'));
const ModeratorOnboardingPage = lazyWithReload(() => import('./pages/ModeratorOnboardingPage'));
const PioniereOnboardingPage = lazyWithReload(() => import('./pages/PioniereOnboardingPage'));
const PreEntryPreviewPage = lazyWithReload(() => import('./pages/PreEntryPreviewPage'));
const PioniereDankePage = lazyWithReload(() =>
  import('./pages/PioniereOnboardingPage').then((m) => ({ default: m.PioniereDankePage }))
);
const ImportPreviewPage = lazyWithReload(() => import('./pages/ImportPreviewPage'));
const ClaimEventsPage = lazyWithReload(() => import('./pages/ClaimEventsPage'));
// Not linked anywhere; hidden (404) for everybody but Super-Admins until it is published.
const ChristmasPage = lazyWithReload(() => import('./pages/ChristmasPage'));

// Helmet updates document.title on the next animation frame; wait a moment so
// page_view carries the new page's title rather than the previous one.
export const PAGE_VIEW_TITLE_DELAY_MS = 150;

// Sends one page_view per navigation (path only, never query or hash) and keeps
// admins out of the statistics.
export function AnalyticsRouteTracker() {
  const { pathname } = useLocation();
  const { role, loading } = useAuth();
  const [consented, setConsented] = useState(() => readConsent() === 'granted');
  const lastSent = useRef(null);
  const { regions, regionId, combinedView } = useRegion();
  const regionLabel = analyticsRegionLabel({ regions, regionId, combinedView });

  // Every event carries the region (only with two or more active regions).
  useEffect(() => {
    setAnalyticsRegion(regionLabel);
  }, [regionLabel]);

  // Treat the visitor as an admin until the auth role is known, so an admin's
  // first page view is never sent.
  useEffect(() => {
    setAnalyticsAdminUser(loading || Boolean(role));
  }, [loading, role]);

  useEffect(() => {
    const onChange = (event) => {
      setConsented(event.detail?.granted === true);
      if (event.detail?.granted !== true) lastSent.current = null;
    };
    window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!consented || loading || role || lastSent.current === pathname) return undefined;
    const timer = setTimeout(() => {
      lastSent.current = pathname;
      trackPageView(pathname, document.title);
    }, PAGE_VIEW_TITLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pathname, consented, loading, role]);

  return null;
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="loading-spinner"></div>;
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  }

  return children;
}

// Areas only Super-Admins may open (e.g. the Theme editor). Everyone else,
// Regions-Moderator:innen included, gets a clear "Kein Zugriff" page instead
// of a half-working editor; the data itself is protected by the rules.
export function SuperAdminRoute({ children }) {
  const { role, loading } = useAuth();
  if (loading) {
    return <div className="loading-spinner"></div>;
  }
  if (role !== 'Admin') {
    return (
      <div className="admin-page">
        <NoAccess />
      </div>
    );
  }
  return children;
}

function AdminReviewRedirect() {
  const navigate = useNavigate();
  const hash =
    typeof window !== 'undefined' && typeof window.location.hash === 'string'
      ? window.location.hash
      : '';
  useEffect(() => {
    navigate(`/admin?tab=review${hash}`, { replace: true });
  }, [navigate, hash]);
  return null;
}

function AppContent() {
  return (
    <RegionProvider>
      <AppLayout />
    </RegionProvider>
  );
}

function AppLayout() {
  return (
    <div className="app-layout">
      <SeedBootstrap />
      <ThemeApplier />
      <LayoutApplier />
      <WinterTheme />
      <OnlineStatusBeacon />
      <ScrollToTop />
      <AnalyticsRouteTracker />
      <PlaceSelectionSync />
      <PushTokenRefresh />
      <Header />
      <NetworkBanner />
      <RegionChooser />
      <AppCheckBanner />
      <ProfileOnboardingGate />
      <main className="main-content">
        <ErrorBoundary>
          <Suspense fallback={<div className="loading-spinner"></div>}>
            <Routes>
              <Route path="/" element={<CalendarPage />} />
              <Route path="/calendar" element={<Navigate to="/" replace />} />
              <Route path="/event/:slug" element={<EventDetailPage />} />
              <Route path="/verzeichnis" element={<DirectoryPage />} />
              <Route path="/regionen" element={<RegionsPage />} />
              <Route path="/favoriten" element={<FavoritesPage />} />
              <Route path="/ueber-uns" element={<AboutPage />} />
              <Route path="/faq" element={<FaqPage />} />
              <Route path="/spenden" element={<SpendenPage />} />
              <Route path="/spenden/danke" element={<SpendenDankePage />} />
              <Route path="/auth-action" element={<AuthActionPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/einladung" element={<ModeratorOnboardingPage />} />
              <Route path="/vorschau/:token" element={<PreEntryPreviewPage />} />
              <Route path="/pioniere" element={<PioniereOnboardingPage />} />
              <Route path="/pioniere/danke" element={<PioniereDankePage />} />
              <Route path="/uebernehmen" element={<ClaimEventsPage />} />
              <Route path="/weihnachtsfeier" element={<ChristmasPage />} />
              <Route path="/datenschutz" element={<LegalPage page="datenschutz" />} />
              <Route path="/impressum" element={<LegalPage page="impressum" />} />
              <Route path="/datenschutz-import" element={<LegalPage page="datenschutz-import" />} />
              {/* Private preview of the event import: noindex, never in sitemap/prerender.
                  /vorschau/:token is the pre-entry preview (both share the same token format). */}
              <Route path="/vorschau/import/:token" element={<ImportPreviewPage />} />
              <Route
                path="/nutzungsbedingungen"
                element={<LegalPage page="nutzungsbedingungen" />}
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute>
                    <AdminPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/review"
                element={
                  <ProtectedRoute>
                    <AdminReviewRedirect />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/theme-editor"
                element={
                  <ProtectedRoute>
                    <SuperAdminRoute>
                      <ThemeEditorPage />
                    </SuperAdminRoute>
                  </ProtectedRoute>
                }
              />
              {/* Open to guests: the wizard asks for the login only at the end (docs/guest-event-draft.md). */}
              <Route path="/admin/new" element={<EventFormPage />} />
              <Route
                path="/admin/edit/:id"
                element={
                  <ProtectedRoute>
                    <EventFormPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profil"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              {/* Guests read the Lagerfeuer too (read-only, Trello 6af1955f); ChatPage gates it. */}
              <Route path="/chat" element={<ChatPage />} />
              <Route
                path="/postfach"
                element={
                  <ProtectedRoute>
                    <MessengerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/postfach/:uid"
                element={
                  <ProtectedRoute>
                    <MessengerPage />
                  </ProtectedRoute>
                }
              />
              {/* Region addresses share the top level with profiles: `/tirol` is a
                  region, `/<username>` a profile (region slugs are reserved
                  usernames). `/` and `/verzeichnis` stay valid. */}
              <Route path="/:regionSlug/verzeichnis" element={<RegionDirectoryRoute />} />
              <Route path="/:regionSlug/ueber-uns" element={<RegionAboutRoute />} />
              <Route path="/:slug" element={<RegionOrProfileRoute />} />
              <Route path="*" element={<ErrorPage type="not-found" />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <ChristmasFab />
      <FeedbackButton />
      <CreateEventFab />
      <PwaInstallPrompt />
      <ChristmasFlyerPopup />
      <DonationPopup />
      <CookieConsent />
      <OutboundLinkTracker />
      <DesignModeLauncher />
    </div>
  );
}

export default function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </HelmetProvider>
  );
}
