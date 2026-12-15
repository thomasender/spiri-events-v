/**
 * Magic Import (docs/magic-import.md): pure helpers of the callable `magicImport` (URL
 * normalisation, address checks against SSRF, readers for schema.org JSON-LD, Open Graph /
 * meta tags, the cleaned page text and the image candidates). No network, no Firebase, so
 * tests/lib/magicImportSource.spec.ts runs them directly. There is no AI: the browser reads the
 * returned sources with the rule-based parser (src/utils/magicImportParse.js).
 *
 * The readers follow src/utils/importScrape.js (manual scraping); that module is ESM in src/
 * and cannot be loaded by the functions build, so the few lines live here again.
 */

export const MAX_INPUT_LENGTH = 20000;
export const MAX_PAGE_TEXT_LENGTH = 12000;
export const MAX_HTML_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 30000;

// Pages behind a login wall: never fetched, the person gets the "copy the text" message.
const LOGIN_WALL_HOSTS = [
  'instagram.com',
  'facebook.com',
  'fb.com',
  'fb.me',
  'threads.net',
  'threads.com',
  'tiktok.com',
  'linkedin.com',
];

export type DetectedInput =
  { kind: 'empty' } | { kind: 'url'; url: string | null } | { kind: 'text'; text: string };

// ── Input ─────────────────────────────────────────────────────────────

const DOMAIN_LIKE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#]\S*)?$/i;

/** See src/utils/magicImportSource.js. */
export function detectInput(raw: unknown): DetectedInput {
  const text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, MAX_INPUT_LENGTH);
  if (!text) return { kind: 'empty' };
  if (!/\s/.test(text)) {
    // A lone link we must not open (internal address, odd port, password) stays a link:
    // `url: null`, so it is reported as unreadable instead of being read as text.
    if (/^https?:\/\//i.test(text)) return { kind: 'url', url: normalizeImportUrl(text) };
    if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && DOMAIN_LIKE.test(text)) {
      return { kind: 'url', url: normalizeImportUrl(`https://${text}`) };
    }
  }
  return { kind: 'text', text };
}

/**
 * The URL in the form we fetch it, or null when it must not be fetched: only http(s), no
 * user name / password, only the standard ports, no fragment, host lower case and not an
 * internal name (`isBlockedHostname`).
 */
export function normalizeImportUrl(
  raw: unknown,
  { allowPort }: { allowPort?: (port: string) => boolean } = {}
): string | null {
  let url: URL;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const portOk = allowPort ? allowPort(url.port) : url.port === '';
  if (!portOk) return null;
  if (isBlockedHostname(url.hostname)) return null;
  url.hash = '';
  return url.toString();
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

/** Instagram, Facebook & Co.: the page needs a login, so we do not even try. */
export function isLoginWallUrl(url: string): boolean {
  const host = hostOf(url);
  return LOGIN_WALL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

// ── Addresses (SSRF) ─────────────────────────────────────────────────

/** Names that point into a private network whatever DNS says. */
export function isBlockedHostname(hostname: unknown): boolean {
  const host = String(hostname ?? '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (/\.(local|internal|intranet|lan|home|corp|localdomain)$/.test(host)) return true;
  if (host === 'metadata' || host === 'metadata.google.internal') return true;
  if (isIpLiteral(host)) return !isPublicIp(host);
  // A bare name without a dot ("intranet") is resolved by the local network only.
  return !host.includes('.');
}

function parseIpv4(ip: string): number[] | null {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return nums.every((n) => n >= 0 && n <= 255) ? nums : null;
}

function parseIpv6(ip: string): number[] | null {
  let s = String(ip).toLowerCase();
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(':')) return null;
  // Embedded IPv4 at the end ("::ffff:10.0.0.1").
  let tail: number[] = [];
  const lastColon = s.lastIndexOf(':');
  const last = s.slice(lastColon + 1);
  if (last.includes('.')) {
    const v4 = parseIpv4(last);
    if (!v4) return null;
    tail = [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]];
    s = s.slice(0, lastColon + 1);
    if (!s.endsWith('::')) s = s.slice(0, -1);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const toGroups = (part: string) => (part ? part.split(':') : []);
  const head = toGroups(halves[0]);
  const rest = halves.length === 2 ? toGroups(halves[1]) : [];
  const groupsNeeded = 8 - tail.length;
  let groups: string[];
  if (halves.length === 2) {
    const fill = groupsNeeded - head.length - rest.length;
    if (fill < 0) return null;
    groups = [...head, ...Array<string>(fill).fill('0'), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== groupsNeeded) return null;
  const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  if (nums.some((n) => Number.isNaN(n))) return null;
  return [...nums, ...tail];
}

function isIpLiteral(host: string): boolean {
  return Boolean(parseIpv4(host) || parseIpv6(host));
}

function isPublicIpv4([a, b, c]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}

/**
 * True only for a public unicast address. Private, loopback, link-local (incl. the cloud
 * metadata address 169.254.169.254), carrier-grade NAT, documentation, multicast and
 * reserved ranges are refused, IPv4-mapped / NAT64 IPv6 by their embedded IPv4.
 * Anything unparsable counts as not public.
 */
export function isPublicIp(ip: string): boolean {
  const v4 = parseIpv4(ip);
  if (v4) return isPublicIpv4(v4);
  const g = parseIpv6(ip);
  if (!g) return false;
  if (g.every((n) => n === 0)) return false; // ::
  if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return false; // ::1
  // ::ffff:a.b.c.d (mapped) and 64:ff9b::a.b.c.d (NAT64): judge the IPv4 inside.
  const mapped = g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff;
  const nat64 = g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0);
  const compat = g.slice(0, 6).every((n) => n === 0);
  if (mapped || nat64 || compat) {
    return isPublicIpv4([g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff]);
  }
  if ((g[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return false; // fec0::/10 site-local (deprecated)
  if ((g[0] & 0xff00) === 0xff00) return false; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x0100 && g.slice(1, 4).every((n) => n === 0)) return false; // discard
  return (g[0] & 0xe000) === 0x2000; // global unicast 2000::/3
}

// ── Reading a page ───────────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  shy: '',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  euro: '€',
  bdquo: '„',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
};

function safeCodePoint(n: number): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}

export function decodeEntities(s: unknown): string {
  return String(s ?? '')
    .replace(/&#(\d+);/g, (_, n) => safeCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => safeCodePoint(parseInt(n, 16)))
    .replace(
      /&([a-z]+);/gi,
      (m, name: string) => ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? m
    );
}

type Json = Record<string, unknown>;

function asArray(v: unknown): unknown[] {
  return v == null ? [] : Array.isArray(v) ? v : [v];
}

function plain(v: unknown, max = 500): string {
  if (v == null) return '';
  if (typeof v === 'string') return decodeEntities(v).replace(/\s+/g, ' ').trim().slice(0, max);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Json;
    return plain(o.name ?? o['@value'] ?? '', max);
  }
  return '';
}

/** Long text with its paragraphs: HTML breaks / blocks become new lines, tags are dropped. */
function multiline(v: unknown, max = 5000): string {
  if (typeof v !== 'string') return plain(v, max);
  return decodeEntities(
    decodeEntities(v)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function isEventNode(node: Json): boolean {
  return asArray(node['@type']).some((t) => /Event$/.test(String(t)));
}

function collectEvents(node: unknown, out: Json[], depth = 0): void {
  if (!node || typeof node !== 'object' || depth > 6 || out.length >= 20) return;
  if (Array.isArray(node)) {
    node.forEach((n) => collectEvents(n, out, depth + 1));
    return;
  }
  const obj = node as Json;
  if (isEventNode(obj)) out.push(obj);
  for (const key of ['@graph', 'subEvent', 'event', 'itemListElement', 'item', 'mainEntity']) {
    collectEvents(obj[key], out, depth + 1);
  }
}

function compactLocation(loc: unknown): Json | null {
  const first = asArray(loc)[0];
  if (!first) return null;
  if (typeof first === 'string') return { name: plain(first) };
  if (typeof first !== 'object') return null;
  const f = first as Json;
  const type = asArray(f['@type']).map(String);
  if (type.includes('VirtualLocation')) return { virtual: true, url: plain(f.url) };
  const addr = f.address;
  const address: Json =
    typeof addr === 'string'
      ? { streetAddress: plain(addr) }
      : addr && typeof addr === 'object'
        ? {
            streetAddress: plain((addr as Json).streetAddress),
            postalCode: plain((addr as Json).postalCode),
            addressLocality: plain((addr as Json).addressLocality),
            addressRegion: plain((addr as Json).addressRegion),
            addressCountry: plain((addr as Json).addressCountry),
          }
        : {};
  return { name: plain(f.name), ...address };
}

function compactOffers(offers: unknown): Json[] {
  return asArray(offers)
    .slice(0, 5)
    .map((o) =>
      o && typeof o === 'object'
        ? {
            name: plain((o as Json).name),
            price: plain((o as Json).price),
            lowPrice: plain((o as Json).lowPrice),
            highPrice: plain((o as Json).highPrice),
            priceCurrency: plain((o as Json).priceCurrency),
            url: plain((o as Json).url),
          }
        : { price: plain(o) }
    );
}

function dropEmpty(obj: Json): Json {
  const out: Json = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === '' || v == null) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === 'object' && !Array.isArray(v)) {
      const inner = dropEmpty(v as Json);
      if (Object.keys(inner).length) out[k] = inner;
      continue;
    }
    out[k] = Array.isArray(v)
      ? v.map((x) => (x && typeof x === 'object' ? dropEmpty(x as Json) : x))
      : v;
  }
  return out;
}

/**
 * schema.org Event objects of a page (all JSON-LD blocks, `@graph`, lists, sub-events),
 * reduced to the fields the extraction needs. Broken blocks are skipped. At most 20.
 */
export function parseJsonLdEvents(html: unknown): Json[] {
  const found: Json[] = [];
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(html ?? '')))) {
    try {
      collectEvents(JSON.parse(m[1].trim()), found);
    } catch {
      /* a broken block is skipped */
    }
  }
  return found.slice(0, 20).map((e) =>
    dropEmpty({
      type: plain(asArray(e['@type'])[0]),
      name: plain(e.name),
      description: multiline(e.description, 6000),
      startDate: plain(e.startDate),
      endDate: plain(e.endDate),
      doorTime: plain(e.doorTime),
      eventAttendanceMode: plain(e.eventAttendanceMode),
      eventStatus: plain(e.eventStatus),
      location: compactLocation(e.location) ?? {},
      organizer: plain(asArray(e.organizer)[0]),
      offers: compactOffers(e.offers),
      isAccessibleForFree: e.isAccessibleForFree === true || e.isAccessibleForFree === 'true',
      url: plain(e.url),
    })
  );
}

function metaContent(html: string, attr: string, name: string): string {
  const re = new RegExp(`<meta\\b[^>]*>`, 'gi');
  const want = name.toLowerCase();
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[0];
    const key = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag);
    if (!key || key[1].trim().toLowerCase() !== want) continue;
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (content) return plain(content[1] ?? content[2], 2000);
  }
  return '';
}

export interface OpenGraph {
  title?: string;
  description?: string;
  image?: string;
  url?: string;
  siteName?: string;
}

/** Open Graph and the classic meta tags of a page: `{ title, description, image, url, siteName }`. */
export function parseOpenGraph(html: unknown): OpenGraph {
  const source = String(html ?? '');
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(source);
  return dropEmpty({
    title: metaContent(source, 'property', 'og:title') || plain(titleTag?.[1] ?? ''),
    description:
      metaContent(source, 'property', 'og:description') ||
      metaContent(source, 'name', 'description'),
    image: metaContent(source, 'property', 'og:image'),
    url: metaContent(source, 'property', 'og:url'),
    siteName: metaContent(source, 'property', 'og:site_name'),
  }) as OpenGraph;
}

/**
 * Visible text of a page: head, scripts, styles, navigation, forms and comments removed,
 * block elements as line breaks, whitespace collapsed, at most `max` characters.
 */
export function extractPageText(html: unknown, max = MAX_PAGE_TEXT_LENGTH): string {
  return decodeEntities(
    String(html ?? '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(
        /<(head|script|style|noscript|svg|template|iframe|nav|form|select)\b[\s\S]*?<\/\1>/gi,
        ' '
      )
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|ul|ol|table|dd|dt)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n[ \n]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

export interface PageSources {
  url: string;
  jsonLd: Json[];
  openGraph: OpenGraph;
  pageText: string;
  images: string[];
}

const MAX_IMAGES = 4;

/**
 * Candidate photos of a page, best first: og:image, twitter:image, the `image` of a JSON-LD
 * Event. Resolved against the page URL; only http(s) URLs whose host is not internal
 * (`normalizeImportUrl`). At most MAX_IMAGES. They are only offered ("Als Titelbild
 * verwenden"); fetching one goes through the same guarded fetch.
 */
export function extractImageUrls(html: unknown, baseUrl: string): string[] {
  const source = String(html ?? '');
  const raw = [
    metaContent(source, 'property', 'og:image'),
    metaContent(source, 'property', 'og:image:secure_url'),
    metaContent(source, 'name', 'twitter:image'),
  ];
  const events: Json[] = [];
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    try {
      collectEvents(JSON.parse(m[1].trim()), events);
    } catch {
      /* skipped */
    }
  }
  for (const e of events) {
    for (const img of asArray(e.image)) {
      raw.push(
        typeof img === 'string'
          ? img
          : img && typeof img === 'object'
            ? String((img as Json).url ?? (img as Json).contentUrl ?? '')
            : ''
      );
    }
  }
  const out: string[] = [];
  for (const r of raw) {
    if (!r) continue;
    let absolute: string;
    try {
      absolute = new URL(decodeEntities(r).trim(), baseUrl).toString();
    } catch {
      continue;
    }
    const url = normalizeImportUrl(absolute);
    if (url && !out.includes(url)) out.push(url);
    if (out.length >= MAX_IMAGES) break;
  }
  return out;
}

/**
 * Everything the browser gets from a fetched page, in the order it should trust it: JSON-LD
 * events, Open Graph / meta, the cleaned page text, and photo candidates.
 */
export function buildPageSources(url: string, html: unknown): PageSources {
  return {
    url,
    jsonLd: parseJsonLdEvents(html),
    openGraph: parseOpenGraph(html),
    pageText: extractPageText(html),
    images: extractImageUrls(html, url),
  };
}

/** True when a fetched page gave us anything to read at all. */
export function hasPageContent(sources: PageSources): boolean {
  return (
    sources.jsonLd.length > 0 ||
    Boolean(sources.openGraph.title || sources.openGraph.description) ||
    sources.pageText.length >= 40
  );
}
