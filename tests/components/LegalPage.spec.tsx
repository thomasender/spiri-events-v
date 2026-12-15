import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { describe, it, expect } from 'vitest';
import LegalPage from '../../src/pages/LegalPage';
import { DEFAULT_REGION_CONTEXT, RegionContext } from '../../src/hooks/useRegion';
import { TERMS_LAST_UPDATED } from '../../src/utils/terms';

/**
 * Replaces tests/integration/datenschutz-formatierung.spec.ts.
 *
 * The legal pages run their copy through a small inline formatter
 * (`*bold*` -> <strong>, `- ` -> <ul><li>). That is pure rendering logic and
 * needs neither a browser nor Firebase, so it lives here instead of costing a
 * Playwright run in two engines.
 */
function renderLegalPage(page: 'datenschutz' | 'impressum' | 'nutzungsbedingungen') {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <LegalPage page={page} />
      </MemoryRouter>
    </HelmetProvider>
  );
}

describe('LegalPage formatting', () => {
  it('renders *markers* as <strong> instead of literal asterisks', () => {
    const { container } = renderLegalPage('datenschutz');

    expect(screen.getByText('Datenschutzerklärung')).toBeInTheDocument();

    const strongTexts = Array.from(container.querySelectorAll('strong')).map((el) =>
      el.textContent?.trim()
    );
    expect(strongTexts).toContain('Account-Daten:');
    expect(strongTexts).toContain('Bei der Registrierung:');
    expect(strongTexts).toContain('Was bedeutet das für Sie?');

    // No literal asterisk markup survives into the rendered text.
    expect(container.textContent).not.toContain('*Account-Daten:*');
    expect(container.textContent).not.toContain('*Bei der Registrierung:*');
  });

  it('renders dash-prefixed lines as <ul> bullet lists', () => {
    const { container } = renderLegalPage('datenschutz');

    const lists = container.querySelectorAll('ul');
    expect(lists.length).toBeGreaterThan(0);

    const allItems = Array.from(container.querySelectorAll('li')).map((el) =>
      el.textContent?.trim()
    );
    expect(allItems).toContain('E-Mail-Adresse (für die Authentifizierung)');

    // The dash markers themselves are consumed, not printed.
    expect(container.textContent).not.toContain('- E-Mail-Adresse');
  });

  it('preserves the text content while reformatting', () => {
    const { container } = renderLegalPage('datenschutz');
    expect(container.textContent).toContain('Firebase Authentication');
    expect(container.textContent).toContain('Auskunftsrecht');
  });

  it('describes Google Analytics (consent only) and no longer claims "no tracking"', () => {
    const { container } = renderLegalPage('datenschutz');
    const text = container.textContent ?? '';
    expect(text).toContain('7. Statistik mit Google Analytics (nur mit Einwilligung)');
    expect(text).toContain('Cookie-Einstellungen');
    expect(text).not.toContain('Kein Tracking');
    expect(text).not.toContain('keine Tracking-Dienste');
  });

  it('numbers the sections consecutively and every "Abschnitt N" points to one of them', () => {
    const { container } = renderLegalPage('datenschutz');
    const numbers = Array.from(container.querySelectorAll('h2')).map((h) =>
      Number(/^(\d+)\./.exec(h.textContent ?? '')?.[1])
    );
    expect(numbers).toEqual(numbers.map((_n, i) => i + 1));

    const text = container.textContent ?? '';
    const refs = [...text.matchAll(/Abschnitte? (\d+)(?: und (\d+))?/g)].flatMap((m) =>
      [m[1], m[2]].filter(Boolean).map(Number)
    );
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(numbers).toContain(ref);
    // The calendar export section is where the cross references say it is.
    const headings = Array.from(container.querySelectorAll('h2')).map((h) => h.textContent);
    expect(headings[12]).toMatch(/^13\. Kalender-Export/);
    expect(headings[8]).toMatch(/^9\. Firebase/);
  });

  it('explains the read-only support view of Super-Admins without message texts', () => {
    const { container } = renderLegalPage('datenschutz');
    const text = container.textContent ?? '';
    expect(text).toContain('Hilfe bei Fragen und Problemen (Support)');
    expect(text).toContain('nie den Inhalt von Nachrichten');
    expect(text).toContain('In der Support-Ansicht (siehe Abschnitt 3)');
  });

  it('renders the Impressum content', () => {
    const { container } = renderLegalPage('impressum');
    expect(screen.getByText('Impressum')).toBeInTheDocument();
    expect(container.textContent).toContain('ZVR-Zahl');
  });

  it('names the map data sources and licence links in Datenschutz and Impressum', () => {
    for (const page of ['datenschutz', 'impressum'] as const) {
      const { container, unmount } = renderLegalPage(page);
      expect(container.textContent).toContain('BEV');
      expect(container.textContent).toContain('swisstopo');
      expect(container.textContent).toContain('Natural Earth');
      expect(container.textContent).toContain('verändert');
      expect(
        container.querySelector('a[href="https://creativecommons.org/licenses/by-sa/2.0/"]')
      ).not.toBeNull();
      unmount();
    }
  });
});

describe('LegalPage Instagram channels (per region)', () => {
  const renderWith = (page: 'datenschutz' | 'impressum', regions: Array<Record<string, unknown>>) =>
    render(
      <HelmetProvider>
        <RegionContext.Provider value={{ ...DEFAULT_REGION_CONTEXT, regions } as never}>
          <MemoryRouter>
            <LegalPage page={page} />
          </MemoryRouter>
        </RegionContext.Provider>
      </HelmetProvider>
    );
  const vbg = { id: 'vorarlberg', name: 'Vorarlberg' };
  const tirol = { id: 'tirol', name: 'Tirol', instagramHandle: '@tribetirol' };
  const wien = { id: 'wien', name: 'Wien' };

  it("Vorarlberg only: today's wording, no channel list", () => {
    const { container } = renderLegalPage('datenschutz');
    expect(container.textContent).toContain(
      'Wir betreiben den Instagram-Kanal @tribevorarlberg, auf dem wir Veranstaltungen bewerben.'
    );
    expect(container.textContent).toContain('auf unserem Instagram-Kanal (als Beitrag');
    expect(screen.queryByTestId('legal-instagram-channels')).toBeNull();
  });

  it('section 12 is titled sharing elsewhere, has an anchor and names partners, Telegram and WhatsApp', () => {
    const { container } = renderLegalPage('datenschutz');
    const heading = container.querySelector('#social-media');
    expect(heading).toHaveTextContent(
      '12. Teilen Ihrer Events an anderen Orten, z. B. Social Media (freiwillig)'
    );
    expect(container.textContent).toContain('Partner-Webseiten');
    expect(container.textContent).toContain('Telegram- und WhatsApp-Gruppen');
    expect(container.textContent).toContain('Derzeit ist technisch nur Instagram angebunden');
    expect(container.textContent).toContain(
      'Meta Platforms Ireland Limited ist für die Verarbeitung auf Instagram ein eigener Verantwortlicher.'
    );
  });

  it('one channel plus a region without a handle still shows no list', () => {
    renderWith('datenschutz', [vbg, wien]);
    expect(screen.queryByTestId('legal-instagram-channels')).toBeNull();
  });

  it('two channels: generic wording and a collapsed list built from the regions', () => {
    const { container } = renderWith('datenschutz', [vbg, tirol, wien]);
    const details = screen.getByTestId('legal-instagram-channels') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')).toHaveTextContent('Unsere Instagram-Kanäle (2)');
    const links = Array.from(details.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(links).toEqual([
      'https://www.instagram.com/tribevorarlberg/',
      'https://www.instagram.com/tribetirol/',
    ]);
    expect(details.querySelector('a')).toHaveAttribute('rel', 'noopener noreferrer');
    expect(container.textContent).not.toContain(
      'Wir betreiben den Instagram-Kanal @tribevorarlberg'
    );
    expect(container.textContent).toContain(
      'Wir betreiben für unsere Regionen eigene Instagram-Kanäle'
    );
    expect(container.textContent).toContain('Meta Platforms Ireland Limited');
  });

  it('Impressum: unchanged for one channel, the collapsed "Region: @name" list for several', () => {
    const first = renderLegalPage('impressum');
    expect(
      first.container.querySelector('a[href="https://www.instagram.com/tribevorarlberg"]')
    ).not.toBeNull();
    expect(screen.queryByTestId('legal-instagram-channels')).toBeNull();
    first.unmount();
    renderWith('impressum', [vbg, tirol, wien]);
    const details = screen.getByTestId('legal-instagram-channels');
    expect(details.querySelector('summary')).toHaveTextContent('Unsere Instagram-Kanäle (2)');
    const items = Array.from(details.querySelectorAll('li')).map((li) => li.textContent);
    expect(items).toEqual(['Vorarlberg: @tribevorarlberg', 'Tirol: @tribetirol']);
    expect(details.querySelector('a[href="https://www.instagram.com/tribetirol/"]')).not.toBeNull();
  });

  it('a name stored for the single active region replaces @tribevorarlberg', () => {
    const own = { ...vbg, instagramHandle: '@tribe.vbg' };
    const ds = renderWith('datenschutz', [own]);
    expect(ds.container.textContent).toContain('Wir betreiben den Instagram-Kanal @tribe.vbg,');
    expect(ds.container.textContent).not.toContain('@tribevorarlberg');
    ds.unmount();
    const { container } = renderWith('impressum', [own]);
    expect(
      container.querySelector('a[href="https://www.instagram.com/tribe.vbg/"]')
    ).not.toBeNull();
    expect(
      container.querySelector('a[href^="https://www.instagram.com/tribevorarlberg"]')
    ).toBeNull();
  });
});

describe('LegalPage Vereinsmitglieder', () => {
  it('has section 20 "Vereinsmitglieder" with an anchor, Mollie and legal bases; "Änderungen" is 23', () => {
    const { container } = renderLegalPage('datenschutz');
    const heading = container.querySelector('h2#vereinsmitglieder');
    expect(heading).toHaveTextContent('20. Vereinsmitglieder');
    const text = heading?.closest('section')?.textContent ?? '';
    expect(text).toContain('Mollie');
    expect(text).toContain('Art. 6 Abs. 1 lit. b DSGVO');
    expect(text).toContain('Art. 6 Abs. 1 lit. a DSGVO');
    const headings = Array.from(container.querySelectorAll('h2')).map((h) => h.textContent);
    expect(headings.some((h) => /^23\. Änderungen/.test(h ?? ''))).toBe(true);
  });

  it('has section 22 "Magic Import" (anchor magic-import): no AI service, photos stay in the browser', () => {
    const { container } = renderLegalPage('datenschutz');
    const heading = container.querySelector('h2#magic-import');
    expect(heading).toHaveTextContent('22. Magic Import');
    const text = heading?.closest('section')?.textContent ?? '';
    expect(text).toContain('keine künstliche Intelligenz');
    expect(text).toContain('nur in Ihrem Browser gelesen');
    expect(text).toContain('nicht gespeichert');
  });
});

describe('LegalPage back link', () => {
  it('leads to the region the visitor came from, not to Vorarlberg', () => {
    render(
      <HelmetProvider>
        <MemoryRouter>
          <RegionContext.Provider value={{ ...DEFAULT_REGION_CONTEXT, pageSlug: 'kaernten' }}>
            <LegalPage page="impressum" />
          </RegionContext.Provider>
        </MemoryRouter>
      </HelmetProvider>
    );
    expect(screen.getByRole('link', { name: 'Zurück zur Startseite' })).toHaveAttribute(
      'href',
      '/kaernten'
    );
  });
});

describe('LegalPage Nutzungsbedingungen', () => {
  it('shows title, date and the core sections, numbered consecutively', () => {
    const { container } = renderLegalPage('nutzungsbedingungen');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Nutzungsbedingungen');
    expect(container.textContent).toContain(`Stand: ${TERMS_LAST_UPDATED}`);
    const headings = Array.from(container.querySelectorAll('h2')).map((h) => h.textContent ?? '');
    for (const part of [
      'Worum es geht',
      'Ein Verein, kein Geschäft',
      'Keine Verpflichtung zum Betrieb',
      'Inhalte von anderen und keine Empfehlung',
      'Deine Inhalte und deine Verantwortung',
      'Einräumung von Nutzungsrechten und Verbreitung über Partnernetzwerke',
      'Respektvolles Miteinander',
      'Moderation, Sperre und Ausschluss',
      'Haftung',
      'Änderungen dieser Nutzungsbedingungen',
      'Anwendbares Recht',
    ]) {
      expect(headings.some((h) => h.includes(part))).toBe(true);
    }
    const numbers = headings.map((h) => Number(/^(\d+)\./.exec(h)?.[1]));
    expect(numbers).toEqual(numbers.map((_n, i) => i + 1));
    const refs = [...(container.textContent ?? '').matchAll(/Abschnitt (\d+)/g)].map((m) =>
      Number(m[1])
    );
    for (const ref of refs) expect(numbers).toContain(ref);
  });

  it('says that showing people and events is no recommendation, and limits liability lawfully', () => {
    const { container } = renderLegalPage('nutzungsbedingungen');
    const text = container.textContent ?? '';
    expect(text).toContain('keine Empfehlung');
    expect(text).toContain('nicht verpflichtet, unsere Entscheidung zu begründen');
    expect(text).toContain('Verletzung von Leben, Körper oder Gesundheit');
    expect(text).toContain('österreichisches Recht');
  });

  it('links the Datenschutz page inside the app (same tab)', () => {
    renderLegalPage('nutzungsbedingungen');
    const link = screen.getAllByRole('link', { name: 'Datenschutzerklärung' })[0];
    expect(link).toHaveAttribute('href', '/datenschutz');
    expect(link).not.toHaveAttribute('target');
  });

  it('grants sharing with partners only with the per-event consent, without placeholders', () => {
    const { container } = renderLegalPage('nutzungsbedingungen');
    const section = container.querySelector('h2#nutzungsrechte')?.closest('section');
    expect(section).toHaveTextContent(/^6\. Einräumung von Nutzungsrechten/);
    const text = section?.textContent ?? '';
    expect(text).toContain('einfache Sublizenzen');
    expect(text).toContain('nur für Veranstaltungen, bei denen du dem Teilen zugestimmt hast');
    expect(text).toContain('nicht automatisch entfernt');
    expect(text).not.toMatch(/\[X\]|Partner-Übersicht|Veranstaltungseinstellungen/);
  });

  it('every deep link between the legal pages has a target on the linked page', () => {
    const pages = ['datenschutz', 'nutzungsbedingungen', 'impressum'] as const;
    const links: string[] = [];
    for (const page of pages) {
      const { container, unmount } = renderLegalPage(page);
      container
        .querySelectorAll('a[href^="/"]')
        .forEach((a) => links.push(a.getAttribute('href') ?? ''));
      unmount();
    }
    const deep = links.filter((href) => href.includes('#'));
    expect(deep).toContain('/datenschutz#partner');
    for (const href of new Set(deep)) {
      const [path, id] = href.slice(1).split('#');
      const { container, unmount } = renderLegalPage(path as (typeof pages)[number]);
      expect(container.querySelector(`#${id}`), href).not.toBeNull();
      unmount();
    }
  });

  it('Datenschutz: partner sharing needs consent (lit. a), the partner list names only Instagram', () => {
    const { container } = renderLegalPage('datenschutz');
    const partner = container.querySelector('h3#partner');
    expect(partner).toHaveTextContent('Aktuelle Partner und Kanäle');
    const text = partner?.closest('section')?.textContent ?? '';
    expect(text).toContain('Weitergabe von Veranstaltungsdaten an Kooperationspartner');
    expect(text).toContain(
      'nur, wenn Sie beim jeweiligen Event dem Teilen zugestimmt haben. Rechtsgrundlage dafür ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO)'
    );
    expect(text).toContain('unser Instagram-Kanal @tribevorarlberg');
    expect(text).toContain('derzeit nicht angebunden');
  });

  it('Datenschutz and Impressum point to the Nutzungsbedingungen; the Haftungsausschluss stays', () => {
    for (const page of ['datenschutz', 'impressum'] as const) {
      const { container, unmount } = renderLegalPage(page);
      // Own page in the same tab (the swisstopo licence link is a different one).
      const link = container.querySelector('a[href="/nutzungsbedingungen"]');
      expect(link).toHaveTextContent('Nutzungsbedingungen');
      expect(link).not.toHaveAttribute('target');
      unmount();
    }
    const { container } = renderLegalPage('impressum');
    expect(container.textContent).toContain('Haftungsausschluss');
    expect(container.textContent).toContain('Rechtswirksamkeit dieses Haftungsausschlusses');
  });
});
