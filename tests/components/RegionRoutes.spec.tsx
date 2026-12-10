import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STATIC_REGIONS, mergeRegions } from '../../src/utils/regions';
import {
  LAST_REGION_STORAGE_KEY,
  REGION_CHOOSER_SEEN_KEY,
  startViewRegions,
} from '../../src/utils/regionRouting';
import { countryForHost } from '../../src/utils/placeExamples';

const mocks = vi.hoisted(() => ({
  regions: { regions: [] as unknown[], loading: false },
  auth: { role: null as string | null, user: null },
  count: null as number | null,
}));

vi.mock('../../src/hooks/useRegionEventCount', () => ({
  useRegionEventCount: () => mocks.count,
}));
vi.mock('../../src/hooks/useLargestRegion', () => ({
  useLargestRegion: () => mocks.largest,
}));
vi.mock('../../src/hooks/useRegions', () => ({ useRegions: () => mocks.regions }));
vi.mock('../../src/hooks/useAuth', () => ({ useAuth: () => mocks.auth }));
vi.mock('react-helmet-async', () => ({
  Helmet: () => null,
  HelmetProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('../../src/pages/CalendarPage', () => ({
  default: () => <div data-testid="calendar-page" />,
}));
vi.mock('../../src/pages/DirectoryPage', () => ({
  default: () => <div data-testid="directory-page" />,
}));
vi.mock('../../src/pages/PublicProfilePage', () => ({
  default: () => <div data-testid="profile-page" />,
}));

import RegionProvider from '../../src/components/RegionProvider';
import { RegionDirectoryRoute, RegionOrProfileRoute } from '../../src/components/RegionRoutes';
import { useEventRegionContext, useRegion } from '../../src/hooks/useRegion';
import { useRegionTexts } from '../../src/hooks/useRegionTexts';

const WITH_TIROL = mergeRegions([{ id: 'tirol', active: true }]);
const WITH_ZUERICH = mergeRegions([
  { id: 'vorarlberg', active: false },
  { id: 'zuerich', active: true },
]);
const WITH_ZUERICH_AND_TIROL = mergeRegions([
  { id: 'tirol', active: true },
  { id: 'zuerich', active: true },
]);

function RegionProbe() {
  const { regionId, isNational } = useRegion();
  return (
    <output data-testid="region-probe">{`${regionId}${isNational ? ' national' : ''}`}</output>
  );
}

// The title the site header shows top left.
function HeaderTitle() {
  return <output data-testid="header-title">{useRegionTexts().headerTitle}</output>;
}

function EventStub() {
  useEventRegionContext({ regionId: 'tirol' });
  return <div data-testid="event-page" />;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RegionProvider>
        <RegionProbe />
        <HeaderTitle />
        <Routes>
          <Route path="/" element={<div data-testid="home-calendar" />} />
          <Route path="/event/:slug" element={<EventStub />} />
          <Route path="/:regionSlug/verzeichnis" element={<RegionDirectoryRoute />} />
          <Route path="/:slug" element={<RegionOrProfileRoute />} />
        </Routes>
      </RegionProvider>
    </MemoryRouter>
  );
}

const probe = () => screen.getByTestId('region-probe').textContent;
const headerTitle = () => screen.getByTestId('header-title').textContent;

beforeEach(() => {
  mocks.regions = { regions: STATIC_REGIONS, loading: false };
  mocks.auth = { role: null, user: null };
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('coming-soon link to the largest region', () => {
  afterEach(() => {
    mocks.largest = null;
  });

  it('names the largest open region and its number of events', () => {
    mocks.largest = { region: { id: 'vorarlberg', name: 'Vorarlberg' }, count: 256 };
    renderAt('/steiermark');
    const link = screen.getByTestId('region-explore');
    expect(link).toHaveTextContent('Andere Regionen erkunden, z. B. Vorarlberg (256 Events)');
    expect(link).toHaveAttribute('href', '/');
  });
});

describe('region or profile at /:slug', () => {
  it('an active region shows the calendar and becomes the context', () => {
    renderAt('/vorarlberg');
    expect(screen.getByTestId('calendar-page')).toBeInTheDocument();
    expect(probe()).toBe('vorarlberg');
  });

  it('a username shows the profile', () => {
    renderAt('/maria-muster');
    expect(screen.getByTestId('profile-page')).toBeInTheDocument();
    expect(screen.queryByTestId('region-coming-soon')).not.toBeInTheDocument();
  });

  it('an inactive region shows the coming-soon page without links to other regions', () => {
    renderAt('/steiermark');
    const page = screen.getByTestId('region-coming-soon');
    expect(page).toHaveTextContent('Der Tribe Steiermark kommt bald.');
    expect(page).toHaveTextContent('Du kennst bewusste Events in der Steiermark?');
    expect(page).toHaveTextContent('in der Steiermark');
    expect(screen.queryByRole('link', { name: /Zum Kalender/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('region-explore')).toHaveTextContent('Andere Regionen erkunden');
    expect(screen.getByTestId('region-explore')).toHaveAttribute('href', '/');
    expect(screen.queryByTestId('profile-page')).not.toBeInTheDocument();
    expect(screen.queryByTestId('calendar-page')).not.toBeInTheDocument();
    expect(screen.queryByTestId('region-preview-note')).not.toBeInTheDocument();
    // An inactive region in the URL does not become the context.
    expect(probe()).toBe('vorarlberg');
  });

  it('coming-soon page: progress in percent (no absolute number), add-event and invite CTAs', () => {
    mocks.count = 15;
    renderAt('/steiermark');
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByTestId('region-progress')).toHaveTextContent('50 %');
    expect(screen.getByTestId('region-progress')).not.toHaveTextContent('15');
    expect(screen.getByTestId('region-add-event')).toHaveAttribute('href', '/login');
    expect(screen.getByTestId('region-invite')).toBeInTheDocument();
    mocks.count = null;
  });

  it('waits for the region config instead of flashing the coming-soon page', () => {
    mocks.regions = { regions: STATIC_REGIONS, loading: true };
    renderAt('/tirol');
    expect(screen.getByTestId('region-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('region-coming-soon')).not.toBeInTheDocument();
  });

  it('a region activated in Firestore shows its calendar', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    renderAt('/tirol');
    expect(screen.getByTestId('calendar-page')).toBeInTheDocument();
    expect(probe()).toBe('tirol');
  });

  it('admins get a note on the coming-soon page (preview seam)', () => {
    mocks.auth = { role: 'Admin', user: null };
    renderAt('/steiermark');
    expect(screen.getByTestId('region-preview-note')).toBeInTheDocument();
  });

  it('/oesterreich redirects to the only active region (Vorarlberg: the home calendar)', () => {
    renderAt('/oesterreich');
    expect(screen.getByTestId('home-calendar')).toBeInTheDocument();
    expect(screen.queryByTestId('region-coming-soon')).toBeNull();
  });

  it('/oesterreich/verzeichnis redirects to the directory of the only active region', () => {
    mocks.regions = {
      regions: mergeRegions([
        { id: 'vorarlberg', active: false },
        { id: 'tirol', active: true },
      ]),
      loading: false,
    };
    renderAt('/oesterreich/verzeichnis');
    expect(screen.getByTestId('directory-page')).toBeInTheDocument();
  });

  it('waits for the region config before redirecting a combined view', () => {
    mocks.regions = { regions: STATIC_REGIONS, loading: true };
    renderAt('/schweiz');
    expect(screen.getByTestId('region-loading')).toBeInTheDocument();
  });

  it('/deutschland is coming soon without an active German region', () => {
    renderAt('/deutschland');
    expect(screen.queryByTestId('profile-page')).toBeNull();
    expect(screen.getByTestId('region-coming-soon')).toHaveTextContent(
      'Der Tribe Deutschland kommt bald.'
    );
  });

  it('/deutschland redirects to the only active German region', () => {
    mocks.regions = {
      regions: mergeRegions([{ id: 'allgaeu', active: true }]),
      loading: false,
    };
    renderAt('/deutschland');
    expect(screen.queryByTestId('region-coming-soon')).toBeNull();
    expect(screen.getByTestId('calendar-page')).toBeInTheDocument();
    expect(probe()).toBe('allgaeu');
  });

  it('/deutschland is the combined view with two German regions', () => {
    mocks.regions = {
      regions: mergeRegions([
        { id: 'allgaeu', active: true },
        { id: 'bodensee', active: true },
      ]),
      loading: false,
    };
    renderAt('/deutschland');
    expect(probe()).toBe('vorarlberg national');
  });

  it('coming-soon pages of Deutschland and Schweiz say what is needed to go live; Österreich needs none', () => {
    const { unmount } = renderAt('/deutschland');
    expect(screen.getByTestId('view-live-hint')).toHaveTextContent(
      'Wir suchen gerade Events für die Landkreise in Deutschland. Wir können erst mit Deutschland live gehen, sobald mindestens ein Landkreis genügend Events hat.'
    );
    unmount();
    renderAt('/schweiz');
    expect(screen.getByTestId('view-live-hint')).toHaveTextContent(
      'Wir suchen gerade Events für die Bezirke in der Schweiz. Wir können erst mit der Schweiz live gehen, sobald mindestens ein Bezirk genügend Events hat.'
    );
  });

  it('/schweiz is coming soon (no Swiss region exists)', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    renderAt('/schweiz');
    expect(screen.getByTestId('region-coming-soon')).toHaveTextContent(
      'Der Tribe Schweiz kommt bald.'
    );
  });

  it('/schweiz redirects to the only active Swiss region', () => {
    mocks.regions = { regions: WITH_ZUERICH, loading: false };
    renderAt('/schweiz');
    expect(screen.queryByTestId('region-coming-soon')).toBeNull();
    expect(screen.getByTestId('calendar-page')).toBeInTheDocument();
    expect(probe()).toBe('zuerich');
  });

  it('/alle-tribes is the combined view with regions of two countries', () => {
    mocks.regions = { regions: WITH_ZUERICH_AND_TIROL, loading: false };
    renderAt('/alle-tribes');
    expect(screen.getByTestId('calendar-page')).toBeInTheDocument();
    expect(probe()).toBe('vorarlberg national');
  });

  it('/alle-tribes with several regions of one country shows that country view', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    renderAt('/alle-tribes');
    expect(probe()).toBe('vorarlberg national');
  });

  it('/schweiz is the combined view with two Swiss regions', () => {
    mocks.regions = {
      regions: mergeRegions([
        { id: 'zuerich', active: true },
        { id: 'innerschweiz', active: true },
      ]),
      loading: false,
    };
    renderAt('/schweiz');
    expect(probe()).toBe('vorarlberg national');
  });

  it('/oesterreich is the combined view once two regions are active', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    renderAt('/oesterreich');
    expect(screen.getByTestId('calendar-page')).toBeInTheDocument();
    expect(probe()).toBe('vorarlberg national');
  });
});

describe('/:regionSlug/verzeichnis', () => {
  it('shows the directory of an active region', () => {
    renderAt('/vorarlberg/verzeichnis');
    expect(screen.getByTestId('directory-page')).toBeInTheDocument();
  });
  it('shows the coming-soon page for an inactive region', () => {
    renderAt('/wien/verzeichnis');
    expect(screen.getByTestId('region-coming-soon')).toHaveTextContent('Wien kommt bald');
  });
  it('is a 404 for anything that is not a region', () => {
    renderAt('/maria-muster/verzeichnis');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Seite nicht gefunden');
  });
});

describe('remembered region', () => {
  it('/ uses the last region opened through its address', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    window.localStorage.setItem(LAST_REGION_STORAGE_KEY, 'tirol');
    renderAt('/');
    expect(screen.getByTestId('home-calendar')).toBeInTheDocument();
    expect(probe()).toBe('tirol');
  });

  it('the URL beats localStorage and is remembered', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    window.localStorage.setItem(LAST_REGION_STORAGE_KEY, 'tirol');
    renderAt('/vorarlberg');
    expect(probe()).toBe('vorarlberg');
    expect(window.localStorage.getItem(LAST_REGION_STORAGE_KEY)).toBe('vorarlberg');
  });

  it('a remembered region that is not active falls back to Vorarlberg', () => {
    window.localStorage.setItem(LAST_REGION_STORAGE_KEY, 'tirol');
    renderAt('/');
    expect(probe()).toBe('vorarlberg');
  });

  it('a throwing localStorage does not crash the app', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    renderAt('/vorarlberg');
    expect(screen.getByTestId('calendar-page')).toBeInTheDocument();
    expect(probe()).toBe('vorarlberg');
  });
});

describe('neutral start calendar on / before anything was chosen', () => {
  function CombinedProbe() {
    const { combinedRegions } = useRegion();
    return (
      <output data-testid="combined-probe">
        {[...new Set(combinedRegions.map((r: { country: string }) => r.country))].join(',')}
      </output>
    );
  }

  it("shows the whole country under the neutral header, never Vorarlberg's", () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    window.localStorage.setItem(REGION_CHOOSER_SEEN_KEY, '1');
    render(
      <MemoryRouter initialEntries={['/']}>
        <RegionProvider>
          <RegionProbe />
          <HeaderTitle />
          <CombinedProbe />
        </RegionProvider>
      </MemoryRouter>
    );
    expect(probe()).toBe('vorarlberg national');
    expect(headerTitle()).toBe('Dein Kalender');
    // jsdom runs on localhost: the Austrian domain rule.
    expect(screen.getByTestId('combined-probe').textContent).toBe('AT');
  });

  it('keeps the Vorarlberg calendar with only Vorarlberg active (dark launch)', () => {
    renderAt('/');
    expect(probe()).toBe('vorarlberg');
    expect(headerTitle()).toBe('Dein Vorarlberger Kalender');
  });

  it('forgetRegion ("Alle Events ansehen") drops the remembered region for the neutral view', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    window.localStorage.setItem(LAST_REGION_STORAGE_KEY, 'tirol');
    let forget: () => void = () => {};
    function Forget() {
      forget = useRegion().forgetRegion;
      return null;
    }
    render(
      <MemoryRouter initialEntries={['/']}>
        <RegionProvider>
          <RegionProbe />
          <Forget />
        </RegionProvider>
      </MemoryRouter>
    );
    expect(probe()).toBe('tirol');
    act(() => forget());
    expect(probe()).toBe('vorarlberg national');
    expect(window.localStorage.getItem(LAST_REGION_STORAGE_KEY)).toBeNull();
  });

  it('a remembered region still wins', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    window.localStorage.setItem(LAST_REGION_STORAGE_KEY, 'tirol');
    renderAt('/');
    expect(probe()).toBe('tirol');
  });
});

describe('startViewRegions: countries of the domain', () => {
  const regions = mergeRegions([
    { id: 'bodensee', active: true },
    { id: 'lauenburg', active: true },
  ]);
  const countries = (country: string) => [
    ...new Set(
      startViewRegions({ pathname: '/', loading: false, activeCount: 3, country, regions })!.map(
        (r: { country: string }) => r.country
      )
    ),
  ];

  it('.de Germany, .ch Switzerland with Liechtenstein, .at Austria', () => {
    expect(countries(countryForHost('deintribe.de', 'de-AT'))).toEqual(['DE']);
    expect(countries(countryForHost('www.deintribe.ch', 'de-DE')).sort()).toEqual(['CH', 'LI']);
    expect(countries(countryForHost('deintribe.at', 'de-DE'))).toEqual(['AT']);
  });

  it('includes regions that are not open yet (all events of the country)', () => {
    const ids = startViewRegions({ pathname: '/', loading: false, activeCount: 3, regions })!.map(
      (r: { id: string }) => r.id
    );
    expect(ids).toContain('vorarlberg');
    expect(ids).toContain('steiermark');
  });

  it('only on / and only while nothing is chosen', () => {
    const base = { loading: false, activeCount: 3, regions };
    expect(startViewRegions({ ...base, pathname: '/verzeichnis' })).toBeNull();
    expect(startViewRegions({ ...base, pathname: '/', hasPlaceSelection: true })).toBeNull();
    expect(startViewRegions({ ...base, pathname: '/', lastRegion: 'bodensee' })).toBeNull();
    expect(startViewRegions({ ...base, pathname: '/', activeCount: 1 })).toBeNull();
  });
});

describe('event pages', () => {
  it("use the event's region as context, the URL stays the event address", () => {
    renderAt('/event/yoga-innsbruck');
    expect(screen.getByTestId('event-page')).toBeInTheDocument();
    expect(probe()).toBe('tirol');
  });
});

describe('neutral header on pages without a region', () => {
  it.each(['/impressum', '/datenschutz'])(
    '%s has the neutral title with two active regions',
    (path) => {
      mocks.regions = { regions: WITH_TIROL, loading: false };
      window.localStorage.setItem(LAST_REGION_STORAGE_KEY, 'tirol');
      renderAt(path);
      expect(headerTitle()).toBe('Dein Kalender');
    }
  );

  it('Impressum keeps the Vorarlberg title with only Vorarlberg active (dark launch)', () => {
    renderAt('/impressum');
    expect(headerTitle()).toBe('Dein Vorarlberger Kalender');
  });
});

describe('neutral header on "Event erstellen" for a region that is not open yet', () => {
  it('/admin/new?region=<inactive> has the neutral title', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    renderAt('/admin/new?region=steiermark');
    expect(headerTitle()).toBe('Dein Kalender');
  });

  it('an open region keeps its title', () => {
    mocks.regions = { regions: WITH_TIROL, loading: false };
    window.localStorage.setItem(LAST_REGION_STORAGE_KEY, 'tirol');
    renderAt('/admin/new?region=tirol');
    expect(headerTitle()).toBe('Dein Tiroler Kalender');
  });

  it('keeps the Vorarlberg title with only Vorarlberg active (dark launch)', () => {
    renderAt('/admin/new?region=steiermark');
    expect(headerTitle()).toBe('Dein Vorarlberger Kalender');
  });
});
