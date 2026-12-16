import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

type PrerenderModule = typeof import('../../scripts/prerender.mjs');

async function importPrerender(): Promise<PrerenderModule> {
  return import('../../scripts/prerender.mjs');
}

// Hoisted mocks for firebase-admin — see loadEventsFromFirestoreAdmin
// describe block below. `vi.hoisted` lets the mocks see variables that are
// initialised inside the mock body itself (which runs before beforeAll).
const { mockInitializeApp, mockAppDelete, mockGetFirestore, mockCollection } = vi.hoisted(() => ({
  mockInitializeApp: vi.fn(),
  mockAppDelete: vi.fn(),
  mockGetFirestore: vi.fn(),
  mockCollection: vi.fn(),
}));

vi.mock('firebase-admin/app', () => ({
  initializeApp: (...args) => mockInitializeApp(...args),
  cert: (cred) => ({ _cred: cred }),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: (...args) => mockGetFirestore(...args),
}));

// mockReturnValue/mockResolvedValue survive vi.clearAllMocks(), so a test that
// configures the admin SDK would otherwise leak into whichever test runs next.
afterEach(() => {
  mockInitializeApp.mockReset();
  mockAppDelete.mockReset();
  mockGetFirestore.mockReset();
  mockCollection.mockReset();
});

async function makeFixtureDir(prefix: string): Promise<string> {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeJson(filePath: string, data: unknown): void {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

async function setupFakeDist(distPath: string): Promise<void> {
  fs.mkdirSync(path.join(distPath, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(distPath, 'assets', 'index-AbCdEfGh.js'), '// fake js bundle');
  fs.writeFileSync(path.join(distPath, 'assets', 'index-AbCdEfGh.css'), '/* fake css */');
  fs.writeFileSync(
    path.join(distPath, 'assets', 'RichTextEditor-XyZwVuTq.css'),
    '/* fake lazy chunk css */'
  );
  fs.writeFileSync(
    path.join(distPath, 'assets', 'RichTextEditor-LmNoPqRs.js'),
    '// fake lazy chunk js'
  );
  fs.writeFileSync(path.join(distPath, 'robots.txt'), 'User-agent: *\nAllow: /\n');
}

const sampleEvents = [
  {
    id: 'firestore-id-1',
    title: 'Yoga Workshop',
    description: 'Entspannter Yoga-Kurs für alle Levels.',
    date: '2026-12-15',
    time: '10:00',
    place: 'Yoga Studio',
    bezirk: 'Dornbirn',
    category: 'Yoga',
    status: 'approved',
    slug: 'yoga-workshop-yoga-studio-20261215',
    contribution: 'free',
    imageUrl: 'https://storage.googleapis.com/bucket/yoga.jpg',
  },
  {
    id: 'firestore-id-2',
    title: 'Tanz Workshop',
    description: 'Tanzen für Anfänger.',
    date: '2026-12-20',
    time: '18:00',
    place: 'Tanzhaus',
    bezirk: 'Bregenz',
    category: 'Tanz',
    status: 'approved',
    slug: 'tanz-workshop-tanzhaus-20261220',
    contribution: 'free',
    imageUrl: { nullValue: null },
  },
  {
    id: 'firestore-id-3',
    title: 'Meditation ohne Slug',
    description: 'Geführte Meditation.',
    date: '2026-12-25',
    time: '19:00',
    place: 'Stille Raum',
    bezirk: 'Feldkirch',
    categories: ['Meditation'],
    status: 'approved',
    contribution: 'free',
    imageUrl: { nullValue: null },
  },
];

// The sample events are dated December 2026; without a fixed clock they turn into past events
// (and drop out of the prerender) as soon as that date has gone by.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T10:00:00') });
});
afterAll(() => {
  vi.useRealTimers();
});

describe('prerender.mjs helpers', () => {
  describe('unfirestore', () => {
    it('converts Firestore emulator export format to plain JS', async () => {
      const { unfirestore } = await importPrerender();
      const input = {
        id: 'abc',
        title: 'Hello',
        imageUrl: { nullValue: null },
        fee: { integerValue: '1500' },
        active: { booleanValue: 'true' },
        tags: { arrayValue: { values: [{ stringValue: 'a' }, { stringValue: 'b' }] } },
        meta: { mapValue: { fields: { created: { timestampValue: '2026-01-01T00:00:00Z' } } } },
        nested: { stringValue: 'deep' },
      };
      expect(unfirestore(input)).toEqual({
        id: 'abc',
        title: 'Hello',
        imageUrl: null,
        fee: 1500,
        active: true,
        tags: ['a', 'b'],
        meta: { created: '2026-01-01T00:00:00Z' },
        nested: 'deep',
      });
    });

    it('leaves plain objects untouched', async () => {
      const { unfirestore } = await importPrerender();
      const plain = { id: 'x', title: 'T', tags: ['a', 'b'] };
      expect(unfirestore(plain)).toEqual(plain);
    });
  });

  describe('getEventFallbackImage', () => {
    it('returns the category-specific image for known categories', async () => {
      const { getEventFallbackImage } = await importPrerender();
      expect(getEventFallbackImage({ category: 'Yoga' })).toBe('/event-fallbacks/yoga.jpg');
      expect(getEventFallbackImage({ category: 'Tanz' })).toBe('/event-fallbacks/tanz.jpg');
    });

    it('returns the Sonstiges fallback for unknown or missing categories', async () => {
      const { getEventFallbackImage } = await importPrerender();
      expect(getEventFallbackImage({})).toBe('/hero.jpeg');
      expect(getEventFallbackImage({ category: 'Wandern' })).toBe('/hero.jpeg');
    });
  });

  describe('getEventOgImage', () => {
    it('uses imageUrl when present, even if category would have its own fallback', async () => {
      const { getEventOgImage } = await importPrerender();
      expect(getEventOgImage({ imageUrl: '/uploads/foo.jpg', category: 'Yoga' })).toBe(
        'https://www.thetribe.at/uploads/foo.jpg'
      );
    });

    it('falls back to the category image when imageUrl is null', async () => {
      const { getEventOgImage } = await importPrerender();
      expect(getEventOgImage({ imageUrl: null, category: 'Yoga' })).toBe(
        'https://www.thetribe.at/event-fallbacks/yoga.jpg'
      );
    });
  });

  describe('getEventPath', () => {
    it('returns the slug if present', async () => {
      const { getEventPath } = await importPrerender();
      expect(getEventPath({ id: 'firestore-id', slug: 'nice-slug' })).toBe('nice-slug');
    });

    it('falls back to id when slug is missing (legacy URLs still work)', async () => {
      const { getEventPath } = await importPrerender();
      expect(getEventPath({ id: 'firestore-id' })).toBe('firestore-id');
    });
  });

  describe('mergeEventsByIdentity', () => {
    it('keeps regionId through unfirestore, normalizeEvent and the merge', async () => {
      const { mergeEventsByIdentity, normalizeEvent, unfirestore } = await importPrerender();
      const fromExport = normalizeEvent(
        unfirestore({ id: 'e1', slug: 's1', regionId: { stringValue: 'tirol' } })
      );
      expect(fromExport.regionId).toBe('tirol');
      const merged = mergeEventsByIdentity([fromExport], [{ id: 'e1', title: 'Live' }]);
      expect(merged[0].regionId).toBe('tirol');
    });

    it('appends events only present in the incoming list (BKtuzVC2)', async () => {
      const { mergeEventsByIdentity } = await importPrerender();
      const base = [{ id: 'old-1', slug: 'old-1', title: 'Old Event', imageUrl: null }];
      const incoming = [
        {
          id: 'new-1',
          slug: 'new-event-2026-09-01',
          title: 'Brand New Event',
          imageUrl: 'https://i.ibb.co/x.jpg',
        },
      ];
      const merged = mergeEventsByIdentity(base, incoming);
      expect(merged).toHaveLength(2);
      expect(merged.map((e) => e.id)).toEqual(['old-1', 'new-1']);
    });

    it('overwrites stale fields on events matched by id (BKtuzVC2)', async () => {
      const { mergeEventsByIdentity } = await importPrerender();
      const base = [{ id: 'evt-1', slug: 'evt-1', title: 'Event 1', imageUrl: null }];
      const incoming = [
        { id: 'evt-1', slug: 'evt-1', title: 'Event 1', imageUrl: 'https://i.ibb.co/x.jpg' },
      ];
      const merged = mergeEventsByIdentity(base, incoming);
      expect(merged).toHaveLength(1);
      expect(merged[0].imageUrl).toBe('https://i.ibb.co/x.jpg');
    });

    it('overwrites stale fields on events matched by slug when ids differ (BKtuzVC2)', async () => {
      const { mergeEventsByIdentity } = await importPrerender();
      const base = [
        { id: 'firestore-id', slug: 'shared-slug', title: 'Old Title', imageUrl: null },
      ];
      const incoming = [
        {
          id: 'live-id',
          slug: 'shared-slug',
          title: 'New Title',
          imageUrl: 'https://i.ibb.co/y.jpg',
        },
      ];
      const merged = mergeEventsByIdentity(base, incoming);
      expect(merged).toHaveLength(1);
      expect(merged[0].imageUrl).toBe('https://i.ibb.co/y.jpg');
      expect(merged[0].title).toBe('New Title');
    });

    it('keeps snapshot events that are absent from the live read (no deletion)', async () => {
      const { mergeEventsByIdentity } = await importPrerender();
      const base = [
        { id: 'kept', slug: 'kept', imageUrl: null },
        { id: 'gone-from-firestore', slug: 'gone-from-firestore', imageUrl: null },
      ];
      const incoming = [{ id: 'kept', slug: 'kept', imageUrl: 'https://i.ibb.co/x.jpg' }];
      const merged = mergeEventsByIdentity(base, incoming);
      expect(merged).toHaveLength(2);
      expect(merged.map((e) => e.id)).toEqual(['kept', 'gone-from-firestore']);
      expect(merged[0].imageUrl).toBe('https://i.ibb.co/x.jpg');
    });

    it('does not mutate the base array', async () => {
      const { mergeEventsByIdentity } = await importPrerender();
      const base = [{ id: 'evt-1', slug: 'evt-1', imageUrl: null }];
      const incoming = [{ id: 'evt-1', slug: 'evt-1', imageUrl: 'https://i.ibb.co/x.jpg' }];
      mergeEventsByIdentity(base, incoming);
      expect(base[0].imageUrl).toBeNull();
    });
  });

  describe('isIncludedInPrerender', () => {
    it('drops trashed events and curated events without the organizer consent', async () => {
      const { isIncludedInPrerender } = await importPrerender();
      const curation = { organizerRef: 'o1', claimable: true };
      expect(isIncludedInPrerender({ status: 'approved' })).toBe(true);
      expect(isIncludedInPrerender({ status: 'trashed' })).toBe(false);
      expect(isIncludedInPrerender({ status: 'pending', curation })).toBe(false);
      expect(isIncludedInPrerender({ status: 'approved', curation })).toBe(false);
      expect(
        isIncludedInPrerender({ status: 'approved', curation: { ...curation, consentAt: 'x' } })
      ).toBe(true);
      expect(isIncludedInPrerender(null)).toBe(false);
    });
  });

  describe('loadEventsFromExport', () => {
    it('reads events from data-export/firestore-export/events.json', async () => {
      const tmp = await makeFixtureDir('prerender-export-');
      writeJson(path.join(tmp, 'events.json'), sampleEvents);
      const { loadEventsFromExport } = await importPrerender();
      const result = loadEventsFromExport(tmp);
      expect(result.events).toHaveLength(3);
      expect(result.events[0].imageUrl).toBe('https://storage.googleapis.com/bucket/yoga.jpg');
      expect(result.events[1].imageUrl).toBeNull();
      expect(result.events[2].category).toBe('Meditation');
    });

    it('returns an empty array (with an error message) when events.json is missing', async () => {
      const tmp = await makeFixtureDir('prerender-empty-');
      const { loadEventsFromExport } = await importPrerender();
      const result = loadEventsFromExport(tmp);
      expect(result.events).toHaveLength(0);
      expect(result.error).toMatch(/events\.json/);
    });
  });

  describe('generateEventHtml', () => {
    it('emits absolute og: and twitter: tags using the event slug (not the id) in the URL', async () => {
      const { generateEventHtml, BASE_URL } = await importPrerender();
      const event = sampleEvents[0];
      const html = generateEventHtml(event);
      expect(html).toContain(
        `<meta property="og:url" content="${BASE_URL}/event/${event.slug}" />`
      );
      expect(html).toContain(`<meta property="og:image" content="${event.imageUrl}" />`);
      expect(html).toContain('<meta property="og:type" content="event" />');
      expect(html).toContain(`<meta name="twitter:image" content="${event.imageUrl}" />`);
      expect(html).toContain('<title>Yoga Workshop | Dein Tribe</title>');
      expect(html).toContain('<link rel="canonical"');
    });

    it('uses the category fallback image when imageUrl is null', async () => {
      const { generateEventHtml, BASE_URL, unfirestore } = await importPrerender();
      const event = unfirestore(sampleEvents[1]);
      const html = generateEventHtml(event);
      expect(html).toContain(
        `<meta property="og:image" content="${BASE_URL}/event-fallbacks/tanz.jpg" />`
      );
      expect(html).toContain(
        `<meta name="twitter:image" content="${BASE_URL}/event-fallbacks/tanz.jpg" />`
      );
    });

    it('escapes user-controlled values in meta tags and titles', async () => {
      const { generateEventHtml } = await importPrerender();
      const event = {
        id: 'x',
        slug: 'evil-<script>',
        title: '"><script>alert(1)</script>',
        description: '<img src=x onerror=alert(1)>',
        date: '2026-12-15',
        place: 'Place & Co',
        bezirk: 'Dornbirn',
        category: 'Yoga',
        status: 'approved',
        contribution: 'free',
        imageUrl: null,
      };
      const html = generateEventHtml(event);
      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(html).toContain('Place &amp; Co');
    });

    it('loads the JS bundle so React can mount on a direct /event/<slug>/ visit (UDhvTSPq)', async () => {
      const { generateEventHtml } = await importPrerender();
      const html = generateEventHtml(sampleEvents[0], undefined, '/assets/index-AbCdEfGh.js');
      // The script tag must come from the path the caller passed — otherwise
      // Firebase Hosting serves the prerendered file with no React at all
      // and visitors from messengers never see Header/Footer/SimilarEvents.
      expect(html).toContain('<script type="module" src="/assets/index-AbCdEfGh.js"></script>');
      // And the visible body must NOT carry the static event fragment;
      // that fragment used to be the only thing the user saw because there
      // was no JS to swap it out for the real React app.
      const visibleBody = html.split('<noscript>')[0];
      expect(visibleBody).not.toContain('class="event-detail-page"');
      expect(visibleBody).toContain('class="prerender-loading"');
    });

    it('links the CSS bundle when provided (UDhvTSPq)', async () => {
      const { generateEventHtml } = await importPrerender();
      const html = generateEventHtml(
        sampleEvents[0],
        undefined,
        '/assets/index-AbCdEfGh.js',
        '/assets/index-AbCdEfGh.css'
      );
      expect(html).toContain('<link rel="stylesheet" href="/assets/index-AbCdEfGh.css" />');
    });

    it('keeps the static event fragment inside <noscript> when a JS bundle is provided (UDhvTSPq)', async () => {
      const { generateEventHtml } = await importPrerender();
      const html = generateEventHtml(sampleEvents[0], undefined, '/assets/index-AbCdEfGh.js');
      const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptMatch).not.toBeNull();
      expect(noscriptMatch[1]).toContain('class="event-detail-page"');
      expect(noscriptMatch[1]).toContain(sampleEvents[0].title);
      // The static fragment escapes HTML in the description so no-JS
      // clients (the only ones who see this) get safe text. JS users see
      // the React-rendered RichTextView instead.
      const eventWithHtmlDescription = {
        ...sampleEvents[0],
        description: '<img src=x onerror=alert(1)>',
      };
      const htmlWithHtml = generateEventHtml(
        eventWithHtmlDescription,
        undefined,
        '/assets/index-AbCdEfGh.js'
      );
      const noscriptWithHtml = htmlWithHtml.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptWithHtml[1]).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(noscriptWithHtml[1]).not.toContain('<img src=x onerror=alert(1)>');
    });

    it('keeps the historical static-only body when no JS bundle path is provided', async () => {
      // Backward compatibility for any caller (or older test) that omits the
      // bundle path — the visible body is the static fragment, no spinner.
      const { generateEventHtml } = await importPrerender();
      const html = generateEventHtml(sampleEvents[0]);
      expect(html).not.toContain('<script type="module"');
      expect(html).not.toContain('class="prerender-loading"');
      expect(html).toContain('class="event-detail-page"');
    });

    it('injects the service-worker registration script on prerendered event pages (eB4vzplD)', async () => {
      // vite-plugin-pwa writes /registerSW.js and /sw.js during build, but it
      // only injects the matching <script> tag into HTMLs that flow through
      // Vite's own HTML transform. Our prerender runs after build and rewrites
      // /event/<slug>/index.html from scratch — so we have to emit the
      // registration snippet ourselves, otherwise the installed PWA never
      // works for users arriving from a messenger preview. We reference the
      // external file rather than inlining so the CSP in firebase.json
      // (script-src 'self' https://apis.google.com) doesn't strip it.
      const { generateEventHtml } = await importPrerender();
      const html = generateEventHtml(sampleEvents[0]);
      expect(html).toContain('<script src="/registerSW.js"></script>');
    });
  });

  describe('generateCalendarPageHtml', () => {
    it('uses event slug in /event/<slug> links', async () => {
      const { generateCalendarPageHtml } = await importPrerender();
      const html = generateCalendarPageHtml([sampleEvents[0]], '/assets/x.js', '/assets/x.css');
      expect(html).toContain(`href="/event/${sampleEvents[0].slug}"`);
      expect(html).not.toContain(`href="/event/${sampleEvents[0].id}"`);
    });

    it('lists a running weekly series whose first date is already past', async () => {
      const { generateCalendarPageHtml, generateSitemap } = await importPrerender();
      const started = new Date();
      started.setDate(started.getDate() - 14);
      const series = {
        ...sampleEvents[0],
        slug: 'laufende-serie',
        date: started.toISOString().split('T')[0],
        recurrence: 'weekly',
      };
      const html = generateCalendarPageHtml([series], '/assets/x.js', '/assets/x.css');
      expect(html).toContain('href="/event/laufende-serie"');
      expect(generateSitemap([series])).toContain('/event/laufende-serie');
    });

    it('renders an animated loading spinner (no misleading "no events" copy) when no upcoming events exist', async () => {
      const { generateCalendarPageHtml } = await importPrerender();
      const pastEvent = { ...sampleEvents[0], date: '2020-01-01' };
      const html = generateCalendarPageHtml([pastEvent], '/assets/x.js', '/assets/x.css');
      expect(html).not.toContain('Keine bevorstehenden');
      expect(html).toContain('class="prerender-loading"');
      expect(html).toContain('@keyframes prerender-spin');
      expect(html).toContain('prefers-reduced-motion');
    });

    it('renders the spinner for JS users and the events list inside <noscript> when upcoming events exist', async () => {
      const { generateCalendarPageHtml } = await importPrerender();
      const html = generateCalendarPageHtml([sampleEvents[0]], '/assets/x.js', '/assets/x.css');
      // JS-enabled users see a clean spinner, then React replaces it with the real calendar.
      expect(html).toContain('class="prerender-loading"');
      // The events list still ships, but only inside <noscript> for no-JS clients.
      const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptMatch).not.toBeNull();
      expect(noscriptMatch[1]).toContain('class="events-list"');
      // And the events list must NOT appear in the visible body — only inside <noscript>.
      const visibleBody = html.split('<noscript>')[0];
      expect(visibleBody).not.toContain('class="events-list"');
    });

    it('injects the service-worker registration script on the prerendered calendar page (eB4vzplD)', async () => {
      // Same rationale as the matching event-page test — without this, the
      // workbox-precached PWA install UX never registers on the prerendered
      // HTMLs, and the "App installieren" affordance silently does nothing.
      const { generateCalendarPageHtml } = await importPrerender();
      const html = generateCalendarPageHtml([sampleEvents[0]], '/assets/x.js', '/assets/x.css');
      expect(html).toContain('<script src="/registerSW.js"></script>');
    });
  });

  describe('theme integration', () => {
    it('renders the dynamic :root block from the provided theme', async () => {
      const { generateEventHtml, THEME_FALLBACK } = await importPrerender();
      const html = generateEventHtml(sampleEvents[0], {
        ...THEME_FALLBACK,
        '--accent-primary': '#abcdef',
      });
      expect(html).toContain('--accent-primary: #abcdef;');
      expect(html).not.toContain('--accent-lavender');
    });

    it('falls back to bundled defaults when a theme token is missing', async () => {
      const { generateEventHtml, THEME_FALLBACK } = await importPrerender();
      const html = generateEventHtml(sampleEvents[0], {
        '--accent-primary': '#abcdef',
      });
      expect(html).toContain(`--accent-primary: #abcdef;`);
      expect(html).toContain(`--bg-primary: ${THEME_FALLBACK['--bg-primary']};`);
    });

    it('ignores unknown keys in the theme snapshot', async () => {
      const { generateEventHtml } = await importPrerender();
      const html = generateEventHtml(sampleEvents[0], {
        '--accent-primary': '#abcdef',
        '--injected-attack': 'expression(alert(1))',
      });
      expect(html).not.toContain('--injected-attack');
    });

    it('loadThemeFromExport returns bundled defaults when theme.json is missing', async () => {
      const tmp = await makeFixtureDir('prerender-theme-missing-');
      const { loadThemeFromExport, THEME_FALLBACK } = await importPrerender();
      const result = loadThemeFromExport(tmp);
      expect(result.theme).toEqual({ ...THEME_FALLBACK });
      expect(result.error).toMatch(/theme\.json/);
    });

    it('loadThemeFromExport unwraps Firestore emulator export fields', async () => {
      const tmp = await makeFixtureDir('prerender-theme-firestore-');
      writeJson(path.join(tmp, 'theme.json'), {
        id: 'theme',
        '--accent-primary': { stringValue: '#abcdef' },
        '--bg-primary': { stringValue: '#000000' },
      });
      const { loadThemeFromExport, THEME_FALLBACK } = await importPrerender();
      const result = loadThemeFromExport(tmp);
      expect(result.theme['--accent-primary']).toBe('#abcdef');
      expect(result.theme['--bg-primary']).toBe('#000000');
      expect(result.theme['--error']).toBe(THEME_FALLBACK['--error']);
      expect(result.error).toBeNull();
    });
  });
});

describe('static index.html (production safety net)', () => {
  it('ships baked-in OG + Twitter meta tags so the homepage preview works even if prerender fails', async () => {
    const { readFileSync } = await import('fs');
    const { resolve } = await import('path');
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toContain('<title>Dein Tribe</title>');
    expect(html).toContain('<meta property="og:title" content="Dein Tribe" />');
    expect(html).toContain('<meta name="twitter:title" content="Dein Tribe" />');
    expect(html).toContain('<meta property="og:type" content="website" />');
    expect(html).toContain('<meta property="og:site_name" content="Dein Tribe" />');
    expect(html).toContain('<meta property="og:url" content="https://www.thetribe.at/" />');
    expect(html).toContain(
      '<meta property="og:image" content="https://www.thetribe.at/hero.jpeg" />'
    );
    expect(html).toContain('<meta property="og:image:width" content="1389" />');
    expect(html).toContain('<meta property="og:image:height" content="768" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain(
      '<meta name="twitter:image" content="https://www.thetribe.at/hero.jpeg" />'
    );
    expect(html).toContain('<link rel="canonical" href="https://www.thetribe.at/" />');
  });

  // Trello nolfWvHb: the default meta/SEO/LLM texts are neutral ("regionaler Kalender
  // für bewusste Veranstaltungen") and name no region; Vorarlberg's own pages keep theirs.
  it('keeps the default meta, manifest, llms.txt and prerendered home page free of region names', async () => {
    const { readFileSync } = await import('fs');
    const { resolve } = await import('path');
    const { DEFAULT_SITE_DESCRIPTION } = await import('../../src/config/brand.js');
    const { generateCalendarPageHtml } = await importPrerender();
    const indexHtml = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    const manifest = readFileSync(resolve(__dirname, '../../public/site.webmanifest'), 'utf8');
    const llms = readFileSync(resolve(__dirname, '../../public/llms.txt'), 'utf8');
    const noPlace = {
      id: 'np',
      slug: 'np',
      title: 'Ohne Ort',
      date: '2099-01-01',
      status: 'approved',
    };
    const home = generateCalendarPageHtml([noPlace], '/assets/a.js', '/assets/a.css');
    for (const text of [indexHtml, manifest, llms, home]) {
      expect(text).not.toMatch(/vorarlberg|bregenz|dornbirn|feldkirch|bludenz/i);
    }
    expect(DEFAULT_SITE_DESCRIPTION).toMatch(/^Regionaler Kalender für bewusste Veranstaltungen/);
    expect(indexHtml).toContain(
      `<meta property="og:description" content="${DEFAULT_SITE_DESCRIPTION}" />`
    );
    expect(JSON.parse(manifest).description).toBe(DEFAULT_SITE_DESCRIPTION);
    expect(home).toContain(
      `<meta property="og:description" content="${DEFAULT_SITE_DESCRIPTION}" />`
    );
  });
});

describe('prerender() end-to-end', () => {
  let tmpRoot: string;
  let distPath: string;
  let exportPath: string;

  beforeEach(async () => {
    tmpRoot = await makeFixtureDir('prerender-e2e-');
    distPath = path.join(tmpRoot, 'dist');
    exportPath = path.join(tmpRoot, 'data-export', 'firestore-export');
    fs.mkdirSync(exportPath, { recursive: true });
    await setupFakeDist(distPath);
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  it('generates one HTML file per event under dist/event/<slug>/index.html', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    const result = await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    for (const event of sampleEvents) {
      const eventPath = event.slug || event.id;
      const expectedPath = path.join(distPath, 'event', eventPath, 'index.html');
      expect(fs.existsSync(expectedPath), `${eventPath} prerender file should exist`).toBe(true);
    }
    expect(result.manifest.eventCount).toBe(3);
    expect(result.manifest.prerenderedPages).toBeGreaterThanOrEqual(5);
  });

  it('skips events whose slug is too long for the filesystem instead of crashing the build', async () => {
    const longSlug = `${'sehr-langer-titel-'.repeat(20)}20261117`;
    const events = [
      ...sampleEvents,
      { ...sampleEvents[0], id: 'long-1', slug: longSlug, title: 'Lang' },
    ];
    writeJson(path.join(exportPath, 'events.json'), events);
    const { prerender, MAX_EVENT_PATH_LENGTH, isEventPathTooLong } = await importPrerender();
    expect(isEventPathTooLong('a'.repeat(MAX_EVENT_PATH_LENGTH))).toBe(false);
    expect(isEventPathTooLong('a'.repeat(MAX_EVENT_PATH_LENGTH + 1))).toBe(true);
    const result = await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });
    expect(fs.existsSync(path.join(distPath, 'event', longSlug))).toBe(false);
    for (const event of sampleEvents) {
      expect(
        fs.existsSync(path.join(distPath, 'event', event.slug || event.id, 'index.html'))
      ).toBe(true);
    }
    expect(fs.existsSync(path.join(distPath, 'sitemap.xml'))).toBe(true);
    expect(result.manifest.eventCount).toBe(4);
  });

  it('keeps building when writing a single event fails', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    // A file where the event folder should go makes mkdir/write fail for that one event.
    fs.mkdirSync(path.join(distPath, 'event'), { recursive: true });
    fs.writeFileSync(path.join(distPath, 'event', sampleEvents[0].slug), 'blocker');
    const { prerender } = await importPrerender();
    await expect(
      prerender({
        rootDir: tmpRoot,
        distPath,
        exportPath,
        skipFirestore: true,
        skipRest: true,
        skipAdmin: true,
      })
    ).resolves.toBeDefined();
    expect(fs.existsSync(path.join(distPath, 'event', sampleEvents[1].slug, 'index.html'))).toBe(
      true
    );
  });

  it('generated event pages contain absolute og: and twitter: tags with the event slug in og:url', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const event = sampleEvents[0];
    const html = fs.readFileSync(path.join(distPath, 'event', event.slug, 'index.html'), 'utf8');
    expect(html).toContain(
      `<meta property="og:url" content="https://www.thetribe.at/event/${event.slug}" />`
    );
    expect(html).toContain('<meta property="og:type" content="event" />');
    expect(html).toMatch(/<meta property="og:image:width" content="1389" \/>/);
    expect(html).toMatch(/<meta property="og:image:height" content="768" \/>/);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<link rel="canonical"');
  });

  it('overwrites dist/index.html with a calendar page that has og: tags', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    fs.writeFileSync(
      path.join(distPath, 'index.html'),
      '<html><body>old placeholder</body></html>'
    );
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const indexHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    expect(indexHtml).toContain('<meta property="og:type" content="website" />');
    expect(indexHtml).toContain(
      '<meta property="og:image" content="https://www.thetribe.at/hero.jpeg" />'
    );
    expect(indexHtml).toContain('<title>Dein Tribe</title>');
    expect(indexHtml).toContain('<meta property="og:title" content="Dein Tribe" />');
    expect(indexHtml).not.toContain('old placeholder');
  });

  it('references the main index-* entry chunk, never a lazy chunk (MCwrJJ5Y)', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const indexHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    expect(indexHtml).toContain('/assets/index-AbCdEfGh.js');
    expect(indexHtml).toContain('/assets/index-AbCdEfGh.css');
    expect(indexHtml).not.toContain('RichTextEditor-');
  });

  it('takes the entry chunk from the Vite index.html when a lazy chunk is also named index-*', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    // A shared lazy chunk built from some `index.js` module, sorting before the entry.
    fs.writeFileSync(path.join(distPath, 'assets', 'index-0Lazy000.js'), '// lazy chunk');
    fs.writeFileSync(
      path.join(distPath, 'index.html'),
      '<html><head><script type="module" crossorigin src="/assets/index-AbCdEfGh.js"></script>' +
        '<link rel="stylesheet" crossorigin href="/assets/index-AbCdEfGh.css"></head></html>'
    );
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const indexHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    expect(indexHtml).toContain('src="/assets/index-AbCdEfGh.js"');
    expect(indexHtml).not.toContain('index-0Lazy000.js');
    const eventHtml = fs.readFileSync(
      path.join(distPath, 'event', sampleEvents[0].slug, 'index.html'),
      'utf8'
    );
    expect(eventHtml).toContain('src="/assets/index-AbCdEfGh.js"');
  });

  it('wires the JS+CSS bundle into every event page so React mounts on a direct /event/<slug>/ visit (UDhvTSPq)', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    for (const event of sampleEvents) {
      const eventPath = event.slug || event.id;
      const eventHtml = fs.readFileSync(
        path.join(distPath, 'event', eventPath, 'index.html'),
        'utf8'
      );
      // Without this tag, visitors who arrive via a messenger link never
      // see the app Header/Footer/SimilarEvents — they get the static
      // fragment only, with the description rendered as escaped markup.
      expect(
        eventHtml,
        `${eventPath}: event page should reference the JS bundle so React can mount`
      ).toContain('<script type="module" src="/assets/index-AbCdEfGh.js"></script>');
      expect(eventHtml, `${eventPath}: event page should reference the CSS bundle`).toContain(
        '<link rel="stylesheet" href="/assets/index-AbCdEfGh.css" />'
      );
      // And the visible body (everything outside <noscript>) must be the
      // spinner — not the historical static event fragment, which would
      // flash unstyled content before React swaps it out.
      const visibleBody = eventHtml.split('<noscript>')[0];
      expect(visibleBody).toContain('class="prerender-loading"');
      expect(visibleBody).not.toContain('class="event-detail-page"');
    }
  });

  it('emits a sitemap.xml with /event/<slug> URLs (not /event/<id>)', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const sitemap = fs.readFileSync(path.join(distPath, 'sitemap.xml'), 'utf8');
    for (const event of sampleEvents) {
      if (!event.slug) continue;
      expect(sitemap).toContain(`https://www.thetribe.at/event/${event.slug}`);
      expect(sitemap).not.toContain(`https://www.thetribe.at/event/${event.id}`);
    }
  });

  it('writes a prerender-manifest.json listing every prerendered page', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const manifest = JSON.parse(
      fs.readFileSync(path.join(distPath, 'prerender-manifest.json'), 'utf8')
    );
    expect(manifest.eventCount).toBe(3);
    expect(manifest.source).toContain('events.json');
    const paths = manifest.pages.map((p: { path: string }) => p.path);
    for (const event of sampleEvents) {
      const path = event.slug ? `/event/${event.slug}/index.html` : `/event/${event.id}/index.html`;
      expect(paths).toContain(path);
    }
  });

  it('uses event id as fallback path when slug is missing (legacy ids)', async () => {
    const legacyOnly = [
      {
        id: 'legacy-firestore-id',
        title: 'Legacy Event',
        date: '2026-12-25',
        place: 'Old Place',
        bezirk: 'Bregenz',
        category: 'Sonstiges',
        status: 'approved',
        contribution: 'free',
        imageUrl: null,
      },
    ];
    writeJson(path.join(exportPath, 'events.json'), legacyOnly);
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const html = fs.readFileSync(
      path.join(distPath, 'event', 'legacy-firestore-id', 'index.html'),
      'utf8'
    );
    expect(html).toContain(
      '<meta property="og:url" content="https://www.thetribe.at/event/legacy-firestore-id" />'
    );
  });

  it('skips events with neither slug nor id and reports them in the manifest', async () => {
    const invalid = [
      {
        title: 'No slug, no id',
        date: '2026-12-25',
        place: 'X',
        bezirk: 'X',
        category: 'Sonstiges',
        status: 'approved',
        contribution: 'free',
        imageUrl: null,
      },
    ];
    writeJson(path.join(exportPath, 'events.json'), invalid);
    const { prerender } = await importPrerender();
    const result = await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    expect(result.manifest.eventCount).toBe(1);
    expect(result.manifest.prerenderedPages).toBe(2);
    expect(result.skippedEvents).toHaveLength(1);
    expect(result.skippedEvents[0].reason).toMatch(/no slug/);
  });

  it('de-duplicates events that share the same slug and keeps the first one', async () => {
    const dupes = [
      { ...sampleEvents[0], id: 'id-a' },
      { ...sampleEvents[0], id: 'id-b' },
    ];
    writeJson(path.join(exportPath, 'events.json'), dupes);
    const { prerender } = await importPrerender();
    const result = await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    expect(result.manifest.eventCount).toBe(2);
    expect(result.skippedEvents).toHaveLength(1);
    expect(result.skippedEvents[0].reason).toMatch(/duplicate path/);
  });

  it('refuses to run without a dist folder (build-before-prerender invariant)', async () => {
    fs.rmSync(distPath, { recursive: true, force: true });
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    await expect(
      prerender({
        rootDir: tmpRoot,
        distPath,
        exportPath,
        skipFirestore: true,
        skipRest: true,
        skipAdmin: true,
      })
    ).rejects.toThrow(/dist folder not found/);
  });

  it('fails soft (no prerendered event pages) when no data is available and Firestore is skipped', async () => {
    const { prerender } = await importPrerender();
    const result = await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });
    expect(result.manifest.eventCount).toBe(0);
    expect(result.writtenFiles.filter((f) => f.path.startsWith('/event/'))).toHaveLength(0);
    expect(fs.existsSync(path.join(distPath, 'sitemap.xml'))).toBe(true);
    expect(fs.existsSync(path.join(distPath, 'prerender-manifest.json'))).toBe(true);
  });

  it('renders a loading spinner in dist/index.html when no upcoming events exist (BqooC4xW)', async () => {
    const pastEvents = sampleEvents.map((e) => ({ ...e, date: '2020-01-01' }));
    writeJson(path.join(exportPath, 'events.json'), pastEvents);
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });
    const indexHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    expect(indexHtml).toContain('class="prerender-loading"');
    expect(indexHtml).not.toContain('Keine bevorstehenden');
  });

  it('embeds the theme snapshot in the generated event HTML', async () => {
    writeJson(path.join(exportPath, 'events.json'), [sampleEvents[0]]);
    writeJson(path.join(exportPath, 'theme.json'), {
      id: 'theme',
      '--accent-primary': { stringValue: '#abcdef' },
    });
    const { prerender } = await importPrerender();
    await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      skipFirestore: true,
      skipRest: true,
      skipAdmin: true,
    });

    const html = fs.readFileSync(
      path.join(distPath, 'event', sampleEvents[0].slug, 'index.html'),
      'utf8'
    );
    expect(html).toContain('--accent-primary: #abcdef;');
    expect(html).not.toContain('--accent-lavender');
  });

  it('still works with an empty snapshot when both live sources fail (BKtuzVC2)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('denied', { status: 403 })));
    writeJson(path.join(exportPath, 'events.json'), []);
    const { prerender } = await importPrerender();
    const result = await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      firebaseConfig: { projectId: 'no-such-project', apiKey: 'invalid' },
      skipFirestore: true,
      skipAdmin: true,
    });
    expect(result.manifest.eventCount).toBe(0);
    expect(result.manifest.prerenderedPages).toBe(2);
    expect(fs.existsSync(path.join(distPath, 'sitemap.xml'))).toBe(true);
  });

  it('keeps using the committed snapshot when the live REST read fails (BKtuzVC2)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('denied', { status: 403 })));
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const { prerender } = await importPrerender();
    const result = await prerender({
      rootDir: tmpRoot,
      distPath,
      exportPath,
      firebaseConfig: { projectId: 'no-such-project', apiKey: 'invalid' },
      skipFirestore: true,
      skipAdmin: true,
    });
    expect(result.manifest.eventCount).toBe(3);
    const html = fs.readFileSync(
      path.join(distPath, 'event', sampleEvents[0].slug, 'index.html'),
      'utf8'
    );
    expect(html).toContain(
      '<meta property="og:image" content="https://storage.googleapis.com/bucket/yoga.jpg" />'
    );
  });
});

describe('loadEventsFromFirestoreAdmin (UIWI8kWx)', () => {
  let savedEnv: { json?: string; path?: string };

  beforeEach(() => {
    savedEnv = {
      json: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
      path: process.env.GOOGLE_APPLICATION_CREDENTIALS,
    };
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (savedEnv.json !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_JSON = savedEnv.json;
    else delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (savedEnv.path !== undefined) process.env.GOOGLE_APPLICATION_CREDENTIALS = savedEnv.path;
    else delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  });

  it('returns an error and no events when no credentials are available anywhere', async () => {
    const { loadEventsFromFirestoreAdmin } = await importPrerender();
    const result = await loadEventsFromFirestoreAdmin({
      projectId: 'spirieventsvbg',
      fallbackPath: '',
    });
    expect(result.events).toEqual([]);
    expect(result.source).toBeNull();
    expect(result.error).toMatch(/No service account credentials available/);
  });

  it('returns an error when FIREBASE_SERVICE_ACCOUNT_JSON is set but not valid JSON', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = 'not json at all';
    const { loadEventsFromFirestoreAdmin } = await importPrerender();
    const result = await loadEventsFromFirestoreAdmin({
      projectId: 'spirieventsvbg',
      fallbackPath: '',
    });
    expect(result.events).toEqual([]);
    expect(result.source).toBeNull();
    expect(result.error).toMatch(/Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON/);
  });

  it('returns an error when GOOGLE_APPLICATION_CREDENTIALS points to a missing file', async () => {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = '/tmp/definitely-does-not-exist.json';
    const { loadEventsFromFirestoreAdmin } = await importPrerender();
    const result = await loadEventsFromFirestoreAdmin({
      projectId: 'spirieventsvbg',
      fallbackPath: '',
    });
    expect(result.events).toEqual([]);
    expect(result.source).toBeNull();
    expect(result.error).toMatch(/Failed to read GOOGLE_APPLICATION_CREDENTIALS/);
  });

  it('drops trashed events so they cannot overwrite an approved twin by slug (GMeDNcIx)', async () => {
    // Repro for the OG-preview regression: when two events share a slug —
    // one approved with imageUrl, one trashed without — the merge logic in
    // `mergeEventsByIdentity` keeps the LAST event processed. Without the
    // filter, the trashed twin wins, the approved `imageUrl` is lost, and
    // the prerendered HTML ships the category fallback image to messenger
    // previews instead of the original photo. We assert the live Admin SDK
    // read filters trashed events out so this race never reaches the merge.
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      type: 'service_account',
      project_id: 'spirieventsvbg',
    });
    const sharedSlug = 'ecstatic-dance-tanz-in-feldkirch-20261013';
    const docs = [
      {
        id: 'approved-event',
        data: () => ({
          title: 'Ecstatic Dance',
          slug: sharedSlug,
          status: 'approved',
          imageUrl: 'https://storage.googleapis.com/bucket/approved.jpg',
          date: '2026-10-13',
          category: 'Tanz',
          bezirk: 'Feldkirch',
          place: 'Ender Saal',
        }),
      },
      {
        id: 'trashed-event',
        data: () => ({
          title: 'Ecstatic Dance',
          slug: sharedSlug,
          status: 'trashed',
          imageUrl: null,
          date: '2026-10-13',
          category: 'Tanz',
          bezirk: 'Feldkirch',
          place: 'Ender Saal',
        }),
      },
      {
        id: 'unrelated-approved',
        data: () => ({
          title: 'Yoga Stunde',
          slug: 'yoga-stunde-dornbirn-20261115',
          status: 'approved',
          imageUrl: null,
          date: '2026-11-15',
          category: 'Yoga',
          bezirk: 'Dornbirn',
          place: 'Studio',
        }),
      },
    ];
    mockInitializeApp.mockReturnValue({
      _name: 'prerender-admin-test',
      delete: mockAppDelete,
    });
    mockAppDelete.mockResolvedValue(undefined);
    const fakeCollection = { get: vi.fn().mockResolvedValue({ docs }) };
    mockCollection.mockReturnValue(fakeCollection);
    const fakeDb = { collection: mockCollection };
    mockGetFirestore.mockReturnValue(fakeDb);
    const { loadEventsFromFirestoreAdmin } = await importPrerender();
    const result = await loadEventsFromFirestoreAdmin({
      projectId: 'spirieventsvbg',
      fallbackPath: '',
    });
    expect(result.error).toBeNull();
    const ids = result.events.map((e) => e.id).sort();
    expect(ids).toEqual(['approved-event', 'unrelated-approved']);
    const approved = result.events.find((e) => e.id === 'approved-event');
    expect(approved.imageUrl).toBe('https://storage.googleapis.com/bucket/approved.jpg');
    expect(result.events.find((e) => e.id === 'trashed-event')).toBeUndefined();
  });
});

describe('resolveServiceAccountCredential (UIWI8kWx)', () => {
  let savedEnv: { json?: string; path?: string };

  beforeEach(() => {
    savedEnv = {
      json: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
      path: process.env.GOOGLE_APPLICATION_CREDENTIALS,
    };
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  });

  afterEach(() => {
    if (savedEnv.json !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_JSON = savedEnv.json;
    else delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (savedEnv.path !== undefined) process.env.GOOGLE_APPLICATION_CREDENTIALS = savedEnv.path;
    else delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  });

  it('prefers FIREBASE_SERVICE_ACCOUNT_JSON over GOOGLE_APPLICATION_CREDENTIALS', async () => {
    const inlineJson = JSON.stringify({ type: 'service_account', project_id: 'inline' });
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = inlineJson;
    process.env.GOOGLE_APPLICATION_CREDENTIALS = '/tmp/definitely-does-not-exist.json';
    const { resolveServiceAccountCredential } = await importPrerender();
    const result = resolveServiceAccountCredential({ fallbackPath: '' });
    expect(result.source).toBe('FIREBASE_SERVICE_ACCOUNT_JSON env var');
    expect(result.credential).toEqual({ type: 'service_account', project_id: 'inline' });
  });

  it('reads from GOOGLE_APPLICATION_CREDENTIALS when no inline JSON is set', async () => {
    const tmpFile = path.join(os.tmpdir(), `sa-cred-${Date.now()}-${Math.random()}.json`);
    fs.writeFileSync(tmpFile, JSON.stringify({ type: 'service_account', project_id: 'from-file' }));
    try {
      process.env.GOOGLE_APPLICATION_CREDENTIALS = tmpFile;
      const { resolveServiceAccountCredential } = await importPrerender();
      const result = resolveServiceAccountCredential({ fallbackPath: '' });
      expect(result.source).toBe(tmpFile);
      expect(result.credential).toEqual({ type: 'service_account', project_id: 'from-file' });
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });

  it('falls back to scripts/service-account.json when nothing is configured', async () => {
    const { resolveServiceAccountCredential } = await importPrerender();
    const result = resolveServiceAccountCredential();
    if (fs.existsSync('scripts/service-account.json')) {
      expect(result.source).toBe('scripts/service-account.json');
      expect(result.credential).toBeDefined();
    } else {
      expect(result.credential).toBeNull();
      expect(result.error).toMatch(/No service account credentials available/);
    }
  });
});

describe('prerender() with skipAdmin (UIWI8kWx)', () => {
  let tmpRoot: string;
  let distPath: string;
  let exportPath: string;
  let savedEnv: { json?: string; path?: string };

  beforeEach(async () => {
    tmpRoot = await makeFixtureDir('prerender-admin-');
    distPath = path.join(tmpRoot, 'dist');
    exportPath = path.join(tmpRoot, 'data-export', 'firestore-export');
    fs.mkdirSync(exportPath, { recursive: true });
    await setupFakeDist(distPath);

    savedEnv = {
      json: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
      path: process.env.GOOGLE_APPLICATION_CREDENTIALS,
    };
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  });

  afterEach(() => {
    if (savedEnv.json !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_JSON = savedEnv.json;
    else delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (savedEnv.path !== undefined) process.env.GOOGLE_APPLICATION_CREDENTIALS = savedEnv.path;
    else delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('does not log an Admin SDK warning when skipAdmin is true', async () => {
    writeJson(path.join(exportPath, 'events.json'), sampleEvents);
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (msg: string) => warnings.push(msg);
    try {
      const { prerender } = await importPrerender();
      const result = await prerender({
        rootDir: tmpRoot,
        distPath,
        exportPath,
        skipFirestore: true,
        skipRest: true,
        skipAdmin: true,
      });
      expect(result.manifest.eventCount).toBe(3);
      expect(warnings.some((w) => w.includes('Admin SDK'))).toBe(false);
    } finally {
      console.warn = origWarn;
    }
  });
});

describe('prerender SEO structured data', () => {
  const base = {
    id: 'e1',
    slug: 'yoga-im-park',
    title: 'Yoga im Park',
    description: '<p>Sanfter Flow &amp; Meditation</p>',
    date: '2026-07-10',
    time: '18:30',
    endTime: '20:00',
    place: 'Stadtpark',
    bezirk: 'Dornbirn',
    category: 'Yoga',
    contribution: 'fee',
    fee: 15,
    organizer: { name: 'Anna Beispiel', email: 'anna@example.com' },
  };

  it('writes start and end as date-times with the Vienna offset (summer and winter)', async () => {
    const { generateEventJsonLd } = await importPrerender();
    const summer = generateEventJsonLd(base);
    expect(summer.startDate).toBe('2026-07-10T18:30:00+02:00');
    expect(summer.endDate).toBe('2026-07-10T20:00:00+02:00');
    const winter = generateEventJsonLd({ ...base, date: '2026-01-10' });
    expect(winter.startDate).toBe('2026-01-10T18:30:00+01:00');
  });

  it('falls back to the bare date without a start time and omits a same-day end', async () => {
    const { generateEventJsonLd } = await importPrerender();
    const ld = generateEventJsonLd({ ...base, time: '', endTime: '' });
    expect(ld.startDate).toBe('2026-07-10');
    expect(ld).not.toHaveProperty('endDate');
  });

  it('uses "offers" (the schema.org property), not "offer"', async () => {
    const { generateEventJsonLd } = await importPrerender();
    const ld = generateEventJsonLd(base);
    expect(ld).not.toHaveProperty('offer');
    expect(ld.offers).toMatchObject({ '@type': 'Offer', price: '15', priceCurrency: 'EUR' });
    const range = generateEventJsonLd({ ...base, fee: 10, feeMax: 20 });
    expect(range.offers).toMatchObject({
      '@type': 'AggregateOffer',
      lowPrice: '10',
      highPrice: '20',
    });
  });

  it('marks cancelled events as cancelled', async () => {
    const { generateEventJsonLd } = await importPrerender();
    expect(generateEventJsonLd(base).eventStatus).toBe('https://schema.org/EventScheduled');
    expect(generateEventJsonLd({ ...base, cancelled: true }).eventStatus).toBe(
      'https://schema.org/EventCancelled'
    );
  });

  it('describes online events with a VirtualLocation and the online attendance mode', async () => {
    const { generateEventJsonLd } = await importPrerender();
    const ld = generateEventJsonLd({ ...base, isOnline: true, link: 'https://zoom.example/x' });
    expect(ld.location).toEqual({ '@type': 'VirtualLocation', url: 'https://zoom.example/x' });
    expect(ld.eventAttendanceMode).toBe('https://schema.org/OnlineEventAttendanceMode');
    expect(generateEventJsonLd(base).eventAttendanceMode).toBe(
      'https://schema.org/OfflineEventAttendanceMode'
    );
  });

  it('adds url and organizer name, but never the organizer email', async () => {
    const { generateEventJsonLd, BASE_URL } = await importPrerender();
    const ld = generateEventJsonLd(base);
    expect(ld.url).toBe(`${BASE_URL}/event/yoga-im-park`);
    expect(ld.organizer).toEqual({ '@type': 'Organization', name: 'Anna Beispiel' });
    expect(JSON.stringify(ld)).not.toContain('anna@example.com');
    expect(ld.description).toBe('Sanfter Flow & Meditation');
  });

  it('cuts long meta descriptions on a word boundary with an ellipsis', async () => {
    const { buildEventDescription } = await importPrerender();
    const long = 'Wort '.repeat(60);
    const out = buildEventDescription({ ...base, description: long });
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith('Wort…')).toBe(true);
    expect(buildEventDescription({ ...base, description: 'Kurz.' })).toBe('Kurz.');
  });

  it('puts the real change date in the sitemap and invents none', async () => {
    const { generateSitemap, toLastmod } = await importPrerender();
    const future = '2099-01-01';
    const xml = generateSitemap([
      { ...base, id: 'a', slug: 'a', date: future, updatedAt: '2026-05-02T10:00:00.000Z' },
      { ...base, id: 'b', slug: 'b', date: future, updatedAt: { seconds: 1780000000 } },
      { ...base, id: 'c', slug: 'c', date: future },
    ]);
    expect(xml).toContain('<loc>https://www.thetribe.at/event/a</loc>');
    expect(xml).toContain('<lastmod>2026-05-02</lastmod>');
    expect(xml).toContain(`<lastmod>${toLastmod({ seconds: 1780000000 })}</lastmod>`);
    const entryC = xml.split('<url>').find((chunk) => chunk.includes('/event/c<'));
    expect(entryC).not.toContain('<lastmod>');
    expect(xml).toContain('/ueber-uns');
    expect(xml).toContain('<loc>https://www.thetribe.at/faq</loc>');
    expect(xml).toContain('/verzeichnis');
    expect(toLastmod('not a date')).toBeNull();
  });

  it('adds Organization data next to WebSite on the calendar page', async () => {
    const { generateCalendarPageHtml } = await importPrerender();
    const html = generateCalendarPageHtml([base], '/assets/a.js', '/assets/a.css');
    const json = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? '';
    const graph = JSON.parse(json)['@graph'];
    expect(graph.map((n: { '@type': string }) => n['@type'])).toEqual(['WebSite', 'Organization']);
    expect(graph[1]).toMatchObject({
      name: 'Dein Tribe',
      logo: expect.stringContaining('/icon-512.png'),
    });
  });
});
