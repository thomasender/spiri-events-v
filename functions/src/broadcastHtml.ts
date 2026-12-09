// Server-side cleaning of the formatted Sammelnachricht (rich text from the
// editor in Verwaltung -> Mitglieder). No Firebase and no dependency, so it is
// unit-testable (tests/lib/broadcastHtml.spec.ts).
//
// The output is rebuilt from scratch rather than filtered: every text run is
// escaped again, only the allowed tags are written (in canonical form, with
// only their validated attributes) and every opened tag is closed. Whatever the
// input looks like, the result can only contain these tags and attributes:
//   p, br, strong, em, u, ul, ol, li          (no attributes)
//   a   href (https / mailto only; http is upgraded to https), plus a fixed
//       target="_blank" rel="noopener noreferrer nofollow"
//   img src (https on Firebase Storage only), alt, width, height (pixels)
// The Postfach sanitises again with DOMPurify before showing it
// (src/utils/sanitize.js), so the two lists must stay compatible.

/** Tags kept with their content; b/i are written as strong/em. */
const KEEP_TAGS: Record<string, string> = {
  p: 'p',
  strong: 'strong',
  b: 'strong',
  em: 'em',
  i: 'em',
  u: 'u',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
  a: 'a',
};

/** Tags whose content is dropped together with the tag. */
const DROP_WITH_CONTENT = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'svg',
  'math',
  'textarea',
  'select',
  'title',
  'head',
  'xmp',
  'noembed',
  'noframes',
];

/** Images only from Firebase Storage (where the editor uploads them), like the client. */
const IMG_SRC_RE =
  /^https:\/\/(?:firebasestorage\.googleapis\.com|storage\.googleapis\.com)\/[^\s"'<>\\]+$/i;
const HREF_RE = /^(?:https:\/\/[^\s"'<>\\]+|mailto:[^\s"'<>\\]+)$/i;
const IMG_SIZE_RE = /^[1-9]\d{0,4}$/;
const URL_MAX = 2048;
const ALT_MAX = 200;

/** Upper bound of the incoming HTML (plain text is capped separately at 1000 characters). */
export const BROADCAST_HTML_MAX = 50_000;
/** At most this many pictures in one Sammelnachricht. */
export const BROADCAST_MAX_IMAGES = 10;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (match, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
      if (code >= 0xd800 && code <= 0xdfff) return '';
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function parseAttributes(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const name = m[1].toLowerCase();
    if (name in out) continue;
    out[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

/** Strips control characters and whitespace a browser would ignore in a URL. */
function cleanUrl(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000- \u007f-\u009f]/g, '');
}

export function safeHref(value: string | undefined): string | null {
  if (!value) return null;
  let url = cleanUrl(value);
  if (/^http:\/\//i.test(url)) url = `https://${url.slice(7)}`;
  if (url.length > URL_MAX || !HREF_RE.test(url)) return null;
  return url;
}

export function safeImageSrc(value: string | undefined): string | null {
  if (!value) return null;
  const url = cleanUrl(value);
  if (url.length > URL_MAX || !IMG_SRC_RE.test(url)) return null;
  return url;
}

function removeDroppedBlocks(html: string): string {
  let out = html.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  for (const tag of DROP_WITH_CONTENT) {
    // Closed blocks first, then an unclosed one up to the end.
    out = out.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '');
    out = out.replace(new RegExp(`<${tag}\\b[\\s\\S]*$`, 'gi'), '');
  }
  return out;
}

/**
 * Returns safe HTML for the Sammelnachricht (see the header for what can be in it).
 * Non-strings and oversized input give ''.
 */
export function sanitizeBroadcastHtml(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > BROADCAST_HTML_MAX) return '';
  const html = removeDroppedBlocks(raw);
  const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  const out: string[] = [];
  const open: string[] = [];
  let images = 0;
  let last = 0;

  const pushText = (text: string) => {
    if (text) out.push(escapeText(decodeEntities(text)));
  };

  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(html)) !== null) {
    pushText(html.slice(last, m.index));
    last = tokenRe.lastIndex;
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();

    if (name === 'br') {
      if (!closing) out.push('<br>');
      continue;
    }
    if (name === 'img') {
      if (closing || images >= BROADCAST_MAX_IMAGES) continue;
      const attrs = parseAttributes(m[3]);
      const src = safeImageSrc(attrs.src);
      if (!src) continue;
      images += 1;
      let tag = `<img src="${escapeAttr(src)}"`;
      const alt = (attrs.alt ?? '').slice(0, ALT_MAX);
      if (alt) tag += ` alt="${escapeAttr(alt)}"`;
      for (const dim of ['width', 'height']) {
        if (attrs[dim] && IMG_SIZE_RE.test(attrs[dim])) tag += ` ${dim}="${attrs[dim]}"`;
      }
      out.push(`${tag}>`);
      continue;
    }
    const tag = KEEP_TAGS[name];
    if (!tag) continue; // unknown tag: dropped, its text stays
    if (closing) {
      const at = open.lastIndexOf(tag);
      if (at === -1) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    if (tag === 'a') {
      const href = safeHref(parseAttributes(m[3]).href);
      // A link without a usable address keeps its text only; nested links are not valid.
      if (!href || open.includes('a')) continue;
      out.push(`<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer nofollow">`);
    } else {
      out.push(`<${tag}>`);
    }
    open.push(tag);
  }
  pushText(html.slice(last));
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join('');
}

/**
 * Plain text of the (already sanitised) HTML: what the inbox summary, the
 * notification e-mail and older app versions show. Paragraphs and list items
 * become line breaks, pictures a short marker.
 */
export function broadcastHtmlToText(html: string): string {
  return decodeEntities(
    html
      // A list item's paragraph must not add an empty line between items.
      .replace(/<li><p>/g, '<li>')
      .replace(/<\/p><\/li>/g, '</li>')
      .replace(/<br>/g, '\n')
      .replace(/<li>/g, '\n• ')
      .replace(/<\/(p|ul|ol)>/g, '\n\n')
      .replace(/<img\b[^>]*>/g, ' [Bild] ')
      .replace(/<[^>]*>/g, '')
  )
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The visible text only (no line breaks or markers), as the editor's counter counts it. */
export function broadcastHtmlVisibleText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, '')).trim();
}

export function broadcastHtmlHasImage(html: string): boolean {
  return /<img\b/.test(html);
}
