import { describe, expect, it } from 'vitest';
import {
  buildPageSources,
  detectInput,
  extractImageUrls,
  extractPageText,
  hasPageContent,
  isBlockedHostname,
  isLoginWallUrl,
  isPublicIp,
  normalizeImportUrl,
  parseJsonLdEvents,
  parseOpenGraph,
} from '../../functions/src/magicImportSource';

const TICKET_PAGE = `<!doctype html><html><head>
<title>Kakao-Zeremonie | Le Studio</title>
<meta property="og:title" content="Kakao-Zeremonie &amp; Klangreise">
<meta property="og:description" content="Ein Abend mit Kakao und Klang.">
<meta property="og:image" content="https://example.at/kakao.jpg">
<meta name="description" content="Fallback description">
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
  {"@type":"Organization","name":"Le Studio"},
  {"@type":"Event","name":"Kakao-Zeremonie","startDate":"2027-03-14T19:00:00+01:00",
   "endDate":"2027-03-14T21:30:00+01:00",
   "location":{"@type":"Place","name":"Le Studio","address":{"@type":"PostalAddress",
     "streetAddress":"Steinebach 7","postalCode":"6850","addressLocality":"Dornbirn"}},
   "description":"<p>Erster Absatz.</p><p>Zweiter&nbsp;Absatz.</p>",
   "image":["/img/kakao-gross.jpg",{"@type":"ImageObject","url":"https://example.at/kakao.jpg"}],
   "organizer":{"@type":"Person","name":"Anna Beispiel"},
   "offers":{"@type":"Offer","price":"35","priceCurrency":"EUR"}}
]}
</script>
<script type="application/ld+json">{ broken json </script>
<style>.x{color:red}</style>
</head><body><nav>Home | Kontakt</nav>
<h1>Kakao-Zeremonie</h1><p>Wir trinken &bdquo;Kakao&ldquo;.</p><ul><li>Kakao</li><li>Klang</li></ul>
<script>alert('x')</script><footer>Impressum</footer></body></html>`;

describe('detectInput', () => {
  it('recognises a link, also without https://', () => {
    expect(detectInput('https://example.at/event')).toEqual({
      kind: 'url',
      url: 'https://example.at/event',
    });
    expect(detectInput('  www.yoga-studio.at/kurse?x=1#top ')).toEqual({
      kind: 'url',
      url: 'https://www.yoga-studio.at/kurse?x=1',
    });
    expect(detectInput('example.com')).toEqual({ kind: 'url', url: 'https://example.com/' });
  });

  it('treats a message (even with a link inside) as text, and empty input as empty', () => {
    expect(detectInput('Sa, 14.3., 19 Uhr Kakao in Dornbirn').kind).toBe('text');
    expect(detectInput('Infos: https://example.at').kind).toBe('text');
    expect(detectInput('   \n ')).toEqual({ kind: 'empty' });
    expect(detectInput('javascript:alert(1)').kind).toBe('text');
  });

  it('keeps a lone link that must not be opened as a link without URL', () => {
    for (const raw of [
      'http://localhost:3000',
      'http://10.0.0.5/admin',
      'http://169.254.169.254/latest/meta-data',
      'https://user:pw@example.at',
      'https://example.at:8443/',
    ]) {
      expect(detectInput(raw)).toEqual({ kind: 'url', url: null });
    }
  });
});

describe('SSRF guards', () => {
  it('only public unicast addresses count as public', () => {
    for (const ip of ['8.8.8.8', '172.32.0.1', '2a00:1450:4001:82a::200e', '::ffff:8.8.8.8']) {
      expect(isPublicIp(ip), ip).toBe(true);
    }
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fe80::1',
      'fd00::1',
      '::ffff:10.0.0.1',
      '::ffff:127.0.0.1',
      '64:ff9b::7f00:1',
      '2001:db8::1',
      'not-an-ip',
    ]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
  });

  it('refuses internal host names and private IP literals', () => {
    for (const host of ['localhost', 'a.localhost', 'printer.local', 'metadata.google.internal']) {
      expect(isBlockedHostname(host), host).toBe(true);
    }
    expect(isBlockedHostname('intranet')).toBe(true);
    expect(isBlockedHostname('10.0.0.1')).toBe(true);
    expect(isBlockedHostname('[::1]')).toBe(true);
    expect(isBlockedHostname('example.at')).toBe(false);
    expect(isBlockedHostname('8.8.8.8')).toBe(false);
  });

  it('normalizeImportUrl: http(s) on standard ports only, no credentials, no fragment', () => {
    expect(normalizeImportUrl('https://Example.AT/a#b')).toBe('https://example.at/a');
    expect(normalizeImportUrl('ftp://example.at')).toBeNull();
    expect(normalizeImportUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeImportUrl('https://example.at:8080')).toBeNull();
    expect(normalizeImportUrl('https://example.at:8080', { allowPort: () => true })).toBe(
      'https://example.at:8080/'
    );
    expect(normalizeImportUrl('https://a:b@example.at')).toBeNull();
    expect(normalizeImportUrl('http://[::1]/')).toBeNull();
  });

  it('knows the login-wall hosts (Instagram, Facebook, ...)', () => {
    expect(isLoginWallUrl('https://www.instagram.com/p/abc/')).toBe(true);
    expect(isLoginWallUrl('https://m.facebook.com/events/1')).toBe(true);
    expect(isLoginWallUrl('https://fb.me/x')).toBe(true);
    expect(isLoginWallUrl('https://notinstagram.com/')).toBe(false);
    expect(isLoginWallUrl('https://example.at/')).toBe(false);
  });
});

describe('reading a page', () => {
  it('JSON-LD: finds the Event inside @graph and skips broken blocks', () => {
    const events = parseJsonLdEvents(TICKET_PAGE);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'Event',
      name: 'Kakao-Zeremonie',
      startDate: '2027-03-14T19:00:00+01:00',
      organizer: 'Anna Beispiel',
      description: 'Erster Absatz.\nZweiter Absatz.',
      location: {
        name: 'Le Studio',
        streetAddress: 'Steinebach 7',
        postalCode: '6850',
        addressLocality: 'Dornbirn',
      },
      offers: [{ price: '35', priceCurrency: 'EUR' }],
    });
  });

  it('JSON-LD: subtypes, arrays and virtual locations', () => {
    const html = `<script type="application/ld+json">[{"@type":"EducationEvent","name":"Online-Kurs",
      "location":{"@type":"VirtualLocation","url":"https://zoom.us/j/1"},
      "eventAttendanceMode":"https://schema.org/OnlineEventAttendanceMode"}]</script>`;
    const [event] = parseJsonLdEvents(html);
    expect(event).toMatchObject({
      type: 'EducationEvent',
      name: 'Online-Kurs',
      location: { virtual: true, url: 'https://zoom.us/j/1' },
    });
    expect(parseJsonLdEvents('<p>nothing</p>')).toEqual([]);
  });

  it('Open Graph with the <title> and meta description as fallbacks', () => {
    expect(parseOpenGraph(TICKET_PAGE)).toEqual({
      title: 'Kakao-Zeremonie & Klangreise',
      description: 'Ein Abend mit Kakao und Klang.',
      image: 'https://example.at/kakao.jpg',
    });
    expect(
      parseOpenGraph('<title>Nur Titel</title><meta content="Beschreibung" name="description">')
    ).toEqual({ title: 'Nur Titel', description: 'Beschreibung' });
  });

  it('page text without head, scripts, styles and navigation; lists kept', () => {
    const text = extractPageText(TICKET_PAGE);
    expect(text).toContain('Kakao-Zeremonie');
    expect(text).toContain('Wir trinken „Kakao“.');
    expect(text).toContain('- Kakao\n- Klang');
    expect(text).not.toMatch(/alert|color:red|Home \| Kontakt|application\/ld/);
    expect(extractPageText(`<p>${'a'.repeat(50)}</p>`, 10)).toHaveLength(10);
  });

  it('photo candidates: og:image first, then the JSON-LD images, absolute and deduplicated', () => {
    expect(extractImageUrls(TICKET_PAGE, 'https://example.at/events/kakao')).toEqual([
      'https://example.at/kakao.jpg',
      'https://example.at/img/kakao-gross.jpg',
    ]);
    // Internal hosts and other schemes are never offered.
    expect(
      extractImageUrls(
        '<meta property="og:image" content="http://10.0.0.1/x.jpg"><meta name="twitter:image" content="data:image/png;base64,AAA">',
        'https://example.at/'
      )
    ).toEqual([]);
  });

  it('buildPageSources / hasPageContent: an empty page is not readable', () => {
    const sources = buildPageSources('https://example.at/', TICKET_PAGE);
    expect(sources.jsonLd).toHaveLength(1);
    expect(sources.images[0]).toBe('https://example.at/kakao.jpg');
    expect(hasPageContent(sources)).toBe(true);
    expect(hasPageContent(buildPageSources('https://example.at/', '<html></html>'))).toBe(false);
  });
});
