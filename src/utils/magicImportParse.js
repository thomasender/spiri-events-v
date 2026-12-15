// Magic Import (docs/magic-import.md): the rule-based reader. No AI, no network, no React.
//
// It turns a pasted text (Instagram post, WhatsApp / Telegram message), the text read from a
// photo (OCR) or a fetched page (JSON-LD, Open Graph, page text from the callable) into the
// same `fields` the wizard mapping understands (magicImportMap.js):
//
//   fields[key] = { value, confidence: 'high' | 'low', hint? } | null
//
// Best effort and careful: only what a rule clearly finds is 'high'. Anything vague is 'low'
// or left out, and the mapping only ever uses 'high' values. Dates come out as YYYY-MM-DD,
// already resolved against `today` (Europe/Vienna): "Sa, 14.3." is the next 14 March from
// today on, "morgen" is tomorrow, "nächsten Samstag" the coming Saturday.
//
// Pure functions: everything is tested in tests/components/magicImportParse.spec.ts.
import { matchCategory, categoryVotes } from './categoryMapping.js';

export const MAX_TEXT_LENGTH = 20000;
const RECENT_PAST_DAYS = 60;

export const PARSE_HINTS = {
  weekdayMismatch: 'Wochentag und Datum passen nicht zusammen, bitte prüfen.',
  pastPost: 'Der Beitrag scheint älter zu sein, das Datum liegt in der Vergangenheit.',
};

// ── Small helpers ─────────────────────────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function pad(n) {
  return String(n).padStart(2, '0');
}

function isoOf(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

function validYmd(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function weekdayOf(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
}

/** "YYYY-MM-DD" of `now` in Europe/Vienna. */
export function todayInVienna(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Vienna',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const high = (value, hint) =>
  hint ? { value, confidence: 'high', hint } : { value, confidence: 'high' };
const low = (value) => ({ value, confidence: 'low' });

// Emojis, pictographs and their joiners.
const PICTOGRAPHS = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}]/gu;

function stripEmojis(s) {
  return String(s ?? '')
    .replace(PICTOGRAPHS, ' ')
    .replace(/[ \t]{2,}/g, ' ');
}

/** The text as we read it: line breaks unified, odd spaces and dashes made plain. */
export function normalizeText(raw) {
  return String(raw ?? '')
    .slice(0, MAX_TEXT_LENGTH)
    .replace(/\r\n?/g, '\n')
    .replace(/[    ]/g, ' ')
    .replace(/[‐-―−]/g, '–')
    .replace(/[ \t]+\n/g, '\n');
}

// ── Words ─────────────────────────────────────────────────────────────

// Weekday words -> 0 (Sunday) .. 6. Longest first, so "Samstag" wins over "Sa".
const WEEKDAY_WORDS = [
  ['sonntag', 0],
  ['montag', 1],
  ['dienstag', 2],
  ['mittwoch', 3],
  ['donnerstag', 4],
  ['freitag', 5],
  ['samstag', 6],
  ['sonnabend', 6],
  ['sunday', 0],
  ['monday', 1],
  ['tuesday', 2],
  ['wednesday', 3],
  ['thursday', 4],
  ['friday', 5],
  ['saturday', 6],
  ['so', 0],
  ['mo', 1],
  ['di', 2],
  ['mi', 3],
  ['do', 4],
  ['fr', 5],
  ['sa', 6],
  ['sun', 0],
  ['mon', 1],
  ['tue', 2],
  ['wed', 3],
  ['thu', 4],
  ['fri', 5],
  ['sat', 6],
];
const WEEKDAY_MAP = new Map(WEEKDAY_WORDS);
const WEEKDAY_LONG = WEEKDAY_WORDS.filter(([w]) => w.length > 3).map(([w]) => w);
const WEEKDAY_ANY = '(?:' + WEEKDAY_WORDS.map(([w]) => w).join('|') + ')';
const WEEKDAY_LONG_RE = '(?:' + WEEKDAY_LONG.join('|') + ')';

const MONTHS = [
  ['jänner', 1],
  ['jaenner', 1],
  ['januar', 1],
  ['january', 1],
  ['jan', 1],
  ['februar', 2],
  ['feber', 2],
  ['february', 2],
  ['feb', 2],
  ['märz', 3],
  ['maerz', 3],
  ['march', 3],
  ['mär', 3],
  ['mrz', 3],
  ['mar', 3],
  ['april', 4],
  ['apr', 4],
  ['mai', 5],
  ['may', 5],
  ['juni', 6],
  ['june', 6],
  ['jun', 6],
  ['juli', 7],
  ['july', 7],
  ['jul', 7],
  ['august', 8],
  ['aug', 8],
  ['september', 9],
  ['sept', 9],
  ['sep', 9],
  ['oktober', 10],
  ['october', 10],
  ['okt', 10],
  ['oct', 10],
  ['november', 11],
  ['nov', 11],
  ['dezember', 12],
  ['december', 12],
  ['dez', 12],
  ['dec', 12],
];
const MONTH_MAP = new Map(MONTHS);
const MONTH_RE = '(?:' + MONTHS.map(([w]) => w).join('|') + ')';

const ORDINALS = new Map([
  ['1.', 1],
  ['ersten', 1],
  ['erste', 1],
  ['first', 1],
  ['1st', 1],
  ['2.', 2],
  ['zweiten', 2],
  ['zweite', 2],
  ['second', 2],
  ['2nd', 2],
  ['3.', 3],
  ['dritten', 3],
  ['dritte', 3],
  ['third', 3],
  ['3rd', 3],
  ['4.', 4],
  ['vierten', 4],
  ['vierte', 4],
  ['fourth', 4],
  ['4th', 4],
]);

// ── Dates ─────────────────────────────────────────────────────────────

function fullYear(y) {
  if (y == null || y === '') return null;
  const n = Number(y);
  return n < 100 ? 2000 + n : n;
}

/**
 * Day + month without a year -> the date. Start dates: the next such day from `notBefore`
 * (today) on. With a weekday ("Sa, 14.3.") the year whose 14 March is a Saturday wins when
 * it is near: a matching date in the last RECENT_PAST_DAYS days means an old post (the past
 * date, with a hint); a mismatch keeps the next date with a hint.
 */
export function resolveDayMonth(day, month, { notBefore, weekday = null, year = null } = {}) {
  if (year) {
    return validYmd(year, month, day) ? { date: isoOf(year, month, day) } : null;
  }
  if (!ISO_DATE.test(notBefore ?? '')) return null;
  const y0 = Number(notBefore.slice(0, 4));
  let next = null;
  for (let y = y0; y <= y0 + 8 && !next; y += 1) {
    if (validYmd(y, month, day) && isoOf(y, month, day) >= notBefore) next = isoOf(y, month, day);
  }
  if (!next) return null;
  if (weekday == null || weekdayOf(next) === weekday) return { date: next };
  for (let y = y0; y >= y0 - 1; y -= 1) {
    if (!validYmd(y, month, day)) continue;
    const past = isoOf(y, month, day);
    if (past < notBefore && daysBetween(past, notBefore) <= RECENT_PAST_DAYS) {
      if (weekdayOf(past) === weekday) return { date: past, hint: PARSE_HINTS.pastPost };
    }
  }
  return { date: next, hint: PARSE_HINTS.weekdayMismatch };
}

/** The next `weekday` (0-6) on or after `from` (strictly after when `after`). */
export function nextWeekday(from, weekday, { after = false } = {}) {
  let iso = after ? addDays(from, 1) : from;
  for (let i = 0; i < 7; i += 1) {
    if (weekdayOf(iso) === weekday) return iso;
    iso = addDays(iso, 1);
  }
  return iso;
}

/** The next n-th (1-4) `weekday` of a month on or after `from`. */
export function nextNthWeekdayOfMonth(from, weekday, nth) {
  let [y, m] = from.split('-').map(Number);
  for (let i = 0; i < 14; i += 1) {
    const first = isoOf(y, m, 1);
    const firstHit = nextWeekday(first, weekday);
    const candidate = addDays(firstHit, (nth - 1) * 7);
    if (Number(candidate.slice(5, 7)) === m && candidate >= from) return candidate;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return null;
}

function weekdayBefore(text, index) {
  const before = text.slice(Math.max(0, index - 16), index).toLowerCase();
  const m = new RegExp(`(?:^|[^\\p{L}])(${WEEKDAY_ANY})\\.?,?\\s*(?:den\\s+|the\\s+)?$`, 'u').exec(
    before
  );
  return m ? WEEKDAY_MAP.get(m[1]) : null;
}

/**
 * Every date written in the text: `{ index, end, day, month, year, weekday }`, plus ranges
 * ("14.–16.3.", "14. bis 16. März") as two tokens with `rangeTo` on the first. Relative words
 * ("morgen", "nächsten Samstag") come as `{ iso }`.
 */
export function findDateTokens(text, today) {
  const tokens = [];
  const lower = text.toLowerCase();
  const taken = [];
  const free = (a, b) => !taken.some(([x, y]) => a < y && b > x);
  const add = (token) => {
    if (!free(token.index, token.end)) return;
    taken.push([token.index, token.end]);
    tokens.push(token);
  };

  // ISO 2027-03-14
  for (const m of lower.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
    add({ index: m.index, end: m.index + m[0].length, day: +m[3], month: +m[2], year: +m[1] });
  }

  // Numeric range with one month: "14.–16.3.2027", "14.-16.03."
  for (const m of lower.matchAll(
    /(?<![\d.:])(\d{1,2})(?:\.\s?(?:–|-|bis)|\s?[–-])\s?(\d{1,2})\.(\d{1,2})\.(?:(\d{4})|(\d{2})(?![\d:.]|\s*(?:uhr|h\b)))?/dg
  )) {
    const year = fullYear(m[4] ?? m[5]);
    const weekday = weekdayBefore(lower, m.index);
    const mid = m.indices[2][0];
    add({ index: m.index, end: mid, day: +m[1], month: +m[3], year, weekday, rangeTo: true });
    add({ index: mid, end: m.index + m[0].length, day: +m[2], month: +m[3], year });
  }

  // Numeric: "14.3.", "14.03.2027", "14.3.27", "Sa 14.3" (no last dot only after a weekday)
  for (const m of lower.matchAll(
    /(?<![\d.])(\d{1,2})\.(\d{1,2})(\.)?(?:(\d{4})|(\d{2})(?![\d:.]|\s*(?:uhr|h\b))|\s(\d{4}))?(?![\d:])/g
  )) {
    const weekday = weekdayBefore(lower, m.index);
    if (!m[3] && weekday == null && !m[4] && !m[5]) continue;
    // "19.30 Uhr" is a time.
    if (!m[3] && /^\s*(?:uhr|h\b)/.test(lower.slice(m.index + m[0].length))) continue;
    const year = fullYear(m[4] ?? m[5] ?? m[6]);
    add({ index: m.index, end: m.index + m[0].length, day: +m[1], month: +m[2], year, weekday });
  }

  // Textual range "14. bis 16. März 2027", "14.–16. März"
  for (const m of lower.matchAll(
    new RegExp(
      `(?<![\\d.:])(\\d{1,2})\\.?\\s*(?:–|-|bis)\\s*(\\d{1,2})\\.?\\s*(${MONTH_RE})(?![\\p{L}])\\.?(?:\\s*(\\d{4}))?`,
      'dgu'
    )
  )) {
    const month = MONTH_MAP.get(m[3]);
    const year = fullYear(m[4]);
    const weekday = weekdayBefore(lower, m.index);
    const mid = m.indices[2][0];
    add({ index: m.index, end: mid, day: +m[1], month, year, weekday, rangeTo: true });
    add({ index: mid, end: m.index + m[0].length, day: +m[2], month, year });
  }

  // Textual German / English day-first: "14. März 2027", "14 March"
  for (const m of lower.matchAll(
    new RegExp(
      `(?<![\\d.])(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH_RE})(?![\\p{L}])\\.?(?:,?\\s*(\\d{4}))?`,
      'gu'
    )
  )) {
    add({
      index: m.index,
      end: m.index + m[0].length,
      day: +m[1],
      month: MONTH_MAP.get(m[2]),
      year: fullYear(m[3]),
      weekday: weekdayBefore(lower, m.index),
    });
  }

  // English month-first: "March 14, 2027", "Dec 20"
  for (const m of lower.matchAll(
    new RegExp(
      `(?<![\\p{L}])(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d.:])(?:,?\\s*(\\d{4}))?`,
      'gu'
    )
  )) {
    add({
      index: m.index,
      end: m.index + m[0].length,
      day: +m[2],
      month: MONTH_MAP.get(m[1]),
      year: fullYear(m[3]),
      weekday: weekdayBefore(lower, m.index),
    });
  }

  // Relative: "heute", "morgen", "übermorgen", "today", "tomorrow"
  for (const m of lower.matchAll(
    /(?<![\p{L}])(?<!guten |am |jeden |good )(heute|übermorgen|morgen|today|tomorrow)(?![\p{L}])/gu
  )) {
    const offset = { heute: 0, today: 0, morgen: 1, tomorrow: 1, übermorgen: 2 }[m[1]];
    add({ index: m.index, end: m.index + m[0].length, iso: addDays(today, offset) });
  }

  // "nächsten / kommenden / diesen / am Samstag", "next / this Saturday"
  for (const m of lower.matchAll(
    new RegExp(
      `(?<![\\p{L}])(nächsten|naechsten|kommenden|diesen|am|next|this|on)\\s+(${WEEKDAY_LONG_RE})(?![\\p{L}])`,
      'gu'
    )
  )) {
    const weekday = WEEKDAY_MAP.get(m[2]);
    // "am Samstag, 14.3." is the numeric date already.
    if (!free(m.index, m.index + m[0].length + 8)) continue;
    const after = /^(nächsten|naechsten|next)$/.test(m[1]);
    add({
      index: m.index,
      end: m.index + m[0].length,
      iso: nextWeekday(today, weekday, { after }),
      weekdayOnly: true,
    });
  }

  return tokens
    .filter((t) => t.iso || (t.month && validYmd(t.year ?? 2028, t.month, t.day)))
    .sort((a, b) => a.index - b.index);
}

// ── Times ─────────────────────────────────────────────────────────────

function hm(h, m = 0) {
  const hour = Number(h);
  const min = Number(m || 0);
  if (!(hour >= 0 && hour <= 24 && min >= 0 && min <= 59)) return null;
  return `${pad(hour === 24 ? 0 : hour)}:${pad(min)}`;
}

function ampm(h, m, mer) {
  let hour = Number(h);
  if (hour < 1 || hour > 12) return null;
  if (mer === 'pm' && hour < 12) hour += 12;
  if (mer === 'am' && hour === 12) hour = 0;
  return hm(hour, m);
}

/**
 * Times in the text: `{ index, start, end?, doors }`. "19 Uhr", "19:30", "19.30 Uhr", "7 pm",
 * spans "17:30–18:45", "19 bis 21 Uhr", "von 19 bis 21 Uhr". `doors` marks "Einlass".
 */
export function findTimeTokens(text) {
  const lower = text.toLowerCase();
  const tokens = [];
  const taken = [];
  const free = (a, b) => !taken.some(([x, y]) => a < y && b > x);
  const add = (token) => {
    if (!free(token.index, token.end)) return;
    taken.push([token.index, token.end]);
    const before = lower.slice(Math.max(0, token.index - 14), token.index);
    tokens.push({ ...token, doors: /(einlass|doors|türöffnung)\W*$/.test(before) });
  };
  const H = '(\\d{1,2})';
  const SEP = '\\s*(?:–|-|bis|to|until)\\s*';

  // English with am/pm, also spans "7–9 pm"
  for (const m of lower.matchAll(
    /(?<![\d.:])(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:–|-|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?![\p{L}])/gu
  )) {
    const start = ampm(m[1], m[2], m[3] ?? m[6]);
    const end = ampm(m[4], m[5], m[6]);
    if (start && end) add({ index: m.index, end: m.index + m[0].length, start, endTime: end });
  }
  for (const m of lower.matchAll(/(?<![\d.:])(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?![\p{L}])/gu)) {
    const start = ampm(m[1], m[2], m[3]);
    if (start) add({ index: m.index, end: m.index + m[0].length, start });
  }

  // Spans: "17:30–18:45 (Uhr)", "18.30-20.00", "19 bis 21 Uhr", "19–21h"
  for (const m of lower.matchAll(
    new RegExp(
      `(?<![\\d.:])(?:von\\s+)?${H}(?:([:.])(\\d{2}))?\\s*(?:uhr|h)?${SEP}${H}(?:([:.])(\\d{2}))?\\s*(uhr|h(?![\\p{L}]))?`,
      'gu'
    )
  )) {
    const colon = m[2] === ':' || m[5] === ':';
    const dots = m[2] === '.' && m[5] === '.';
    if (!colon && !dots && !m[7]) continue;
    // "14.–16.3." is a date range, "15–25 €" a price.
    if (/^\s*(?:€|eur|chf|fr\.)/.test(lower.slice(m.index + m[0].length))) continue;
    const start = hm(m[1], m[3]);
    const end = hm(m[4], m[6]);
    if (start && end) add({ index: m.index, end: m.index + m[0].length, start, endTime: end });
  }

  // Single: "19:30", "19.30 Uhr", "19 Uhr", "19h"
  for (const m of lower.matchAll(
    /(?<![\d.:])(\d{1,2})(?:(:)(\d{2})|\.(\d{2})(?=\s*(?:uhr|h(?![\p{L}]))))?\s*(uhr|h(?![\p{L}]))?/gu
  )) {
    if (!m[2] && !m[5]) continue;
    const start = hm(m[1], m[3] ?? m[4]);
    if (start) add({ index: m.index, end: m.index + m[0].length, start });
  }

  return tokens.sort((a, b) => a.index - b.index);
}

// ── Recurrence ────────────────────────────────────────────────────────

/**
 * `{ kind, weekday?, nth?, index }` for "jeden Montag", "wöchentlich", "alle zwei Wochen",
 * "jeden ersten Freitag im Monat", "monatlich"; null when the text names none.
 */
export function findRecurrence(text) {
  const lower = text.toLowerCase();
  const wd = `(${WEEKDAY_LONG_RE}|mo|di|mi|do|fr|sa|so)`;

  let m = new RegExp(
    `(?<![\\p{L}])(?:jeden|jede|am|an jedem|every|on the)\\s+(1\\.|2\\.|3\\.|4\\.|ersten|erste|zweiten|dritten|vierten|first|second|third|fourth|1st|2nd|3rd|4th)\\s+${wd}\\.?(\\s+(?:im|des|eines|of the|of each|of every|each|every|in the)?\\s*(?:monats?|month))?`,
    'u'
  ).exec(lower);
  if (m) {
    const nth = ORDINALS.get(m[1]);
    // "jeden zweiten Freitag" without "im Monat" is every other Friday.
    if (nth === 2 && !m[3]) {
      return { kind: 'biweekly', weekday: WEEKDAY_MAP.get(m[2]), index: m.index };
    }
    return { kind: 'monthlyWeekday', weekday: WEEKDAY_MAP.get(m[2]), nth, index: m.index };
  }

  m = new RegExp(
    `(?<![\\p{L}])(?:alle\\s+(?:2|zwei)\\s+wochen|(?:14|vierzehn)-?\\s?tägig|zweiwöchentlich|zweiwoechentlich|bi-?weekly|every\\s+(?:other|second)\\s+(?:week|${WEEKDAY_LONG_RE}))`,
    'u'
  ).exec(lower);
  if (m) {
    const near = new RegExp(`(?<![\\p{L}])${wd}s?(?![\\p{L}])`, 'u').exec(
      lower.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40)
    );
    return {
      kind: 'biweekly',
      weekday: near && WEEKDAY_MAP.has(near[1]) ? WEEKDAY_MAP.get(near[1]) : null,
      index: m.index,
    };
  }

  m =
    /(?<![\p{L}])(?:monatlich|jeden monat|einmal im monat|monthly|every month|once a month)(?![\p{L}])/u.exec(
      lower
    );
  if (m) return { kind: 'monthly', index: m.index };

  m = new RegExp(
    `(?<![\\p{L}])(?:jeden|jede|immer|every)\\s+(?:(?:woche|week)\\s+(?:am|on)\\s+)?${wd}(?![\\p{L}])`,
    'u'
  ).exec(lower);
  if (m) return { kind: 'weekly', weekday: WEEKDAY_MAP.get(m[1]), index: m.index };

  m =
    /(?<![\p{L}])(montags|dienstags|mittwochs|donnerstags|freitags|samstags|sonntags|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays)(?![\p{L}])/u.exec(
      lower
    );
  if (m) {
    const word = m[1].replace(/s$/, '');
    return { kind: 'weekly', weekday: WEEKDAY_MAP.get(word), index: m.index };
  }

  m =
    /(?<![\p{L}])(?:wöchentlich|woechentlich|weekly|jede woche|every week|einmal pro woche)(?![\p{L}])/u.exec(
      lower
    );
  if (m) {
    const near = new RegExp(`(?<![\\p{L}])${wd}(?![\\p{L}])`, 'u').exec(lower);
    return {
      kind: 'weekly',
      weekday: near ? WEEKDAY_MAP.get(near[1]) : null,
      index: m.index,
    };
  }
  return null;
}

// ── Prices ────────────────────────────────────────────────────────────

const CUR_BEFORE = '(€|eur|euro|chf|sfr\\.?)';
const CUR_AFTER = '(€|eur(?:o)?(?![\\p{L}])|chf|sfr\\.?|fr\\.|franken)';
const AMOUNT = '(\\d{1,4}(?:[.,]\\d{1,2})?)(?:\\s?[,.]–|\\s?[,.]-)?';

function money(s) {
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function currencyOf(sym) {
  return /chf|fr\.|franken|sfr/.test(sym ?? '') ? 'CHF' : 'EUR';
}

const UNIT_STOP =
  /^(preis|preise|kosten|beitrag|eintritt|energieausgleich|gebühr|gebuehr|ticket|tickets|ab|nur|je|pro|price|cost|fee|ca|um|für|fur|von|inkl|zzgl|mit|und|oder)$/i;

/** "Einzelstunde: 20 €" -> "Einzelstunde"; "20 € pro Abend" -> "Abend". At most 21 chars. */
function priceUnit(lineBefore, lineAfter) {
  const after =
    /^\s*(?:\/|pro|per|je|für|for)\s+(?:den |die |das |einen |eine |ein |the |a )?([\p{L}0-9][\p{L}0-9\- ]{1,30}?)(?=\s*(?:[,;.()|]|\s(?:und|oder|inkl)|$))/iu.exec(
      lineAfter
    );
  let unit = after?.[1]?.trim();
  if (!unit) {
    const before = /(?<![\p{L}0-9])([\p{L}0-9][\p{L}0-9\- ]{1,24}?)\s*[:=]?\s*(?:ab\s*)?$/u.exec(
      lineBefore.replace(PICTOGRAPHS, ' ').trimEnd()
    );
    const candidate = before?.[1]?.trim();
    if (candidate && !candidate.split(/\s+/).every((w) => UNIT_STOP.test(w))) {
      unit = candidate
        .split(/\s+/)
        .filter((w, i, arr) => !(i === arr.length - 1 && UNIT_STOP.test(w)))
        .filter((w, i) => !(i === 0 && UNIT_STOP.test(w)))
        .join(' ');
    }
  }
  if (!unit || unit.length > 21 || /^\d+$/.test(unit) || unit.split(/\s+/).length > 3) return null;
  return unit;
}

const FIRST_FREE =
  /(?:(?:erste|1\.)\s*(?:stunde|einheit|klasse|session|termin|probestunde|yogastunde|kursstunde|abend)(?:\s+ist)?\s*(?:gratis|kostenlos|frei|umsonst|free)|(?:probe|schnupper)(?:stunde|einheit|training|klasse)\s*(?:ist\s*)?(?:gratis|kostenlos|umsonst|frei)|(?:gratis|kostenlose|kostenfreie)\s+(?:probe|schnupper)(?:stunde|einheit|training|klasse)|first\s+(?:class|session|lesson)\s+(?:is\s+)?free|free\s+(?:trial|first)\s+(?:class|session|lesson))/i;

const DONATION =
  /(?<![\p{L}])(?:freie spende|auf spendenbasis|spendenbasis|gegen spende|um eine spende|spende(?:n)?\s+(?:erbeten|willkommen)|freiwillige[rn]? (?:spende|beitrag)|energieausgleich (?:nach|frei nach) (?:wahl|ermessen|gefühl)|nach (?:eigenem )?ermessen|pay what you (?:can|want)|by donation|donation based|donation-based|preis nach wahl|frei wählbar)(?![\p{L}])|(?<![\p{L}])(?:spende|donation)(?![\p{L}])/iu;

const FREE =
  /(?<![\p{L}])(?:kostenlos|kostenfrei|gratis|eintritt frei|freier eintritt|eintritt: frei|umsonst|ohne kosten|free entry|free admission|admission free|free of charge|entry free|for free|free event)(?![\p{L}])/iu;

/**
 * The price of the text: `{ type: 'free' | 'fee' | 'donation', price?, priceMax?, unit?,
 * currency?, firstUnitFree }` or null when it says nothing about money.
 */
export function findPrice(text) {
  const lower = text.toLowerCase();
  const firstUnitFree = FIRST_FREE.test(lower);
  // Without "erste Stunde gratis" & Co., so they do not read as "free".
  const rest = lower.replace(new RegExp(FIRST_FREE.source, 'gi'), ' ');

  const prices = [];
  const patterns = [
    new RegExp(`${AMOUNT}\\s*(?:–|-|bis)\\s*${AMOUNT}\\s*${CUR_AFTER}`, 'giu'),
    new RegExp(`${CUR_BEFORE}\\s*${AMOUNT}\\s*(?:–|-|bis)\\s*${AMOUNT}(?![\\d])`, 'giu'),
    new RegExp(`(?<![\\d.,])${AMOUNT}\\s*${CUR_AFTER}`, 'giu'),
    new RegExp(`${CUR_BEFORE}\\s*${AMOUNT}(?![\\d])`, 'giu'),
  ];
  const taken = [];
  patterns.forEach((re, i) => {
    for (const m of rest.matchAll(re)) {
      const a = m.index;
      const b = m.index + m[0].length;
      if (taken.some(([x, y]) => a < y && b > x)) continue;
      taken.push([a, b]);
      let price;
      let priceMax = null;
      let sym;
      if (i === 0) [price, priceMax, sym] = [money(m[1]), money(m[2]), m[3]];
      else if (i === 1) [sym, price, priceMax] = [m[1], money(m[2]), money(m[3])];
      else if (i === 2) [price, sym] = [money(m[1]), m[2]];
      else [sym, price] = [m[1], money(m[2])];
      if (price == null) continue;
      const lineStart = rest.lastIndexOf('\n', a) + 1;
      const lineEndRaw = rest.indexOf('\n', b);
      const lineEnd = lineEndRaw < 0 ? rest.length : lineEndRaw;
      prices.push({
        index: a,
        price,
        priceMax: priceMax != null && priceMax > price ? priceMax : null,
        currency: currencyOf(sym),
        unit: priceUnit(text.slice(lineStart, a), text.slice(b, lineEnd)),
      });
    }
  });
  prices.sort((x, y) => x.index - y.index);

  const donation = DONATION.exec(rest);
  const energy = /energieausgleich/.test(rest);
  // A clear phrase ("freie Spende", "pay what you can") always; a lone "Spende" only without a price.
  if (donation && (!/^(?:spende|donation)$/i.test(donation[0]) || !prices.length)) {
    return { type: 'donation', firstUnitFree: false };
  }
  if (prices.length) {
    const first = prices[0];
    return {
      type: 'fee',
      price: first.price,
      priceMax: first.priceMax,
      unit: first.unit,
      currency: first.currency,
      firstUnitFree,
    };
  }
  if (energy) return { type: 'donation', firstUnitFree: false };
  if (FREE.test(rest)) return { type: 'free', firstUnitFree: false };
  if (firstUnitFree) return { type: null, firstUnitFree: true };
  return null;
}

// ── Links, contacts, handles ─────────────────────────────────────────

const URL_RE =
  /\b(?:https?:\/\/|www\.)[^\s<>"'()]+[^\s<>"'().,;:!?]|(?<![@\w.\-/])[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:at|de|ch|li|com|org|net|eu|info|io|events)(?:\/[^\s<>"'()]*[^\s<>"'().,;:!?])?(?![\w@])/gi;
const HAS_URL = new RegExp(URL_RE.source, 'i');
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE =
  /(?<![\d.:/])(?:\+|00)\d{2,3}[ /-]?\(?0?\)?\d[\d /-]{5,}\d(?![\d.:])|(?<![\d.:/])0\d{2,4}[ /-]?\d[\d /-]{4,}\d(?![\d.:])/g;

const SOCIAL_HOSTS =
  /(?:^|\.)(?:instagram\.com|facebook\.com|fb\.com|fb\.me|tiktok\.com|threads\.net|linkedin\.com|wa\.me|t\.me|whatsapp\.com)$/i;
const MEETING_HOSTS =
  /(?:^|\.)(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|jitsi\.org|meet\.jit\.si|whereby\.com)$/i;
const BOOKING_URL =
  /(?:eventbrite|ticket|tickets|anmeld|register|registr|signup|sign-up|booking|buchen|buchung|checkout|forms\.gle|docs\.google\.com\/forms|calendly|typeform|eversports|fitogram|yogo|tixly|oeticket|bookla|reservix|pretix|shop)/i;
const REGISTRATION_WORDS =
  /(anmeld|registrier|register|buchung|buchen|reserv|tickets?(?![\p{L}])|sign ?up|rsvp|booking|platz sichern|meldet euch|melde dich|melden sie sich)/iu;
const CONTACT_WORDS = /(kontakt|contact|infos?(?![\p{L}])|fragen|questions|telefon|tel\.|mail)/i;

function hostOf(url) {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function findLinks(text) {
  const out = [];
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0];
    const host = hostOf(url);
    if (!host) continue;
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    const line = text.slice(
      lineStart,
      text.indexOf('\n', m.index) < 0 ? text.length : text.indexOf('\n', m.index)
    );
    out.push({
      url,
      index: m.index,
      social: SOCIAL_HOSTS.test(host),
      meeting: MEETING_HOSTS.test(host),
      booking: BOOKING_URL.test(url) || REGISTRATION_WORDS.test(line.replace(url, '')),
    });
  }
  return out;
}

function lineAt(text, index) {
  const start = text.lastIndexOf('\n', index - 1) + 1;
  const endRaw = text.indexOf('\n', index);
  return text.slice(start, endRaw < 0 ? text.length : endRaw);
}

export function findContacts(text) {
  const withoutUrls = text.replace(URL_RE, (u) => ' '.repeat(u.length));
  const items = [];
  for (const m of withoutUrls.matchAll(EMAIL_RE)) {
    items.push({ kind: 'email', value: m[0], index: m.index });
  }
  const withoutMails = withoutUrls.replace(EMAIL_RE, (u) => ' '.repeat(u.length));
  for (const m of withoutMails.matchAll(PHONE_RE)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) continue;
    items.push({ kind: 'phone', value: m[0].trim(), index: m.index });
  }
  return items
    .sort((a, b) => a.index - b.index)
    .map((item) => {
      const line = lineAt(text, item.index);
      return {
        ...item,
        registration: REGISTRATION_WORDS.test(line),
        contact: CONTACT_WORDS.test(line),
      };
    });
}

/** @names of the text (no e-mail addresses), with the @, at most 5. */
export function findInstagramHandles(text) {
  const handles = [];
  const withoutMails = String(text).replace(EMAIL_RE, ' ');
  for (const m of withoutMails.matchAll(/(?<![\p{L}\p{N}._@/])@([A-Za-z0-9._]{2,30})/gu)) {
    const handle = m[1].replace(/\.+$/, '');
    if (!/[A-Za-z]/.test(handle)) continue;
    if (!handles.some((h) => h.toLowerCase() === `@${handle}`.toLowerCase()))
      handles.push(`@${handle}`);
  }
  for (const m of String(text).matchAll(/instagram\.com\/([A-Za-z0-9._]{2,30})(?![\w/]*\/p\/)/gi)) {
    const handle = m[1].replace(/\.+$/, '');
    if (['p', 'reel', 'reels', 'stories', 'explore', 'tv'].includes(handle.toLowerCase())) continue;
    if (!handles.some((h) => h.toLowerCase() === `@${handle}`.toLowerCase()))
      handles.push(`@${handle}`);
  }
  return handles.slice(0, 5);
}

// ── Online ────────────────────────────────────────────────────────────

const ONLINE =
  /(?<![\p{L}])(?:zoom(?:-call|-meeting)?|livestream|live-stream|live stream|webinar|google meet|ms teams|microsoft teams|jitsi|online-event|online event|online-veranstaltung|online-kurs|online-workshop|findet online statt|online via|via zoom|per zoom|über zoom|online über|online on|takes place online|online-retreat|online-meditation)(?![\p{L}])/iu;

// ── Title and description ────────────────────────────────────────────

const LABEL =
  /^\s*(wann|wo|ort|datum|date|zeit|uhrzeit|time|preis|preise|kosten|beitrag|eintritt|energieausgleich|anmeldung|anmelden|info|infos|kontakt|contact|adresse|address|location|treffpunkt|where|when|price|tickets?|link|leitung|mit|with|veranstalter|organizer|host|wer|who|für wen|mitbringen|bring|termine?|dates?|beginn|start|ende|end|einlass)\s*[:：]/i;
const GREETING =
  /^\s*(hallo|hello|hi|hey|liebe|lieber|ihr lieben|servus|grüß|griaß|guten (morgen|tag|abend)|dear|namaste)(?![\p{L}])/iu;
const TITLE_LABEL = /^\s*(?:titel|title|event|was|what|thema|topic)\s*[:：]\s*(.+)$/im;

function withoutHashtags(s) {
  return s.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ');
}

const WEEKDAY_SHORT_RE =
  '(?:' +
  WEEKDAY_WORDS.filter(([w]) => w.length <= 3)
    .map(([w]) => w)
    .join('|') +
  ')';

function stripDateTime(s) {
  return s
    .replace(
      new RegExp(
        `(?<![\\p{L}])(?:(?:am|um|ab|on|at|from|von|jeden|every|immer)\\s+${WEEKDAY_LONG_RE}s?\\.?,?(?![\\p{L}])|${WEEKDAY_LONG_RE}s?\\.?,?\\s*(?=\\d))`,
        'giu'
      ),
      ' '
    )
    .replace(new RegExp(`(?<![\\p{L}])${WEEKDAY_SHORT_RE}\\.?,?\\s*(?=\\d)`, 'giu'), ' ')
    .replace(/(?<![\d.])\d{1,2}\.\s?\d{1,2}\.(?:\d{2,4})?/g, ' ')
    .replace(/\d{4}-\d{2}-\d{2}/g, ' ')
    .replace(new RegExp(`\\d{1,2}\\.?\\s*${MONTH_RE}(?![\\p{L}])\\.?(?:\\s*\\d{4})?`, 'giu'), ' ')
    .replace(
      /(?<![\p{L}\d])(?:(?:um|ab|at|from|von|bis)\s*)?\d{1,2}(?:[:.]\d{2})?\s*(?:(?:–|-|bis)\s*\d{1,2}(?:[:.]\d{2})?\s*)?(?:uhr|h(?![\p{L}])|am(?![\p{L}])|pm(?![\p{L}]))/giu,
      ' '
    )
    .replace(/\d{1,2}:\d{2}(?:\s*(?:–|-)\s*\d{1,2}:\d{2})?/g, ' ')
    .replace(/(?<![\p{L}])(?:am|um|ab)\s*$/iu, ' ');
}

function tidy(s) {
  return s
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|:·•,.*_~>]+|[\s\-–—|:·•,*_~(<]+$/g, '')
    .replace(/\(\s*\)/g, '')
    .trim();
}

/** True when a line holds nothing but date / time / price words (a repetition for the form). */
export function isPureFactsLine(line) {
  const rest = stripDateTime(stripEmojis(line))
    .replace(LABEL, ' ')
    .replace(/\d{1,4}(?:[.,]\d{1,2})?\s*(?:€|eur(?:o)?|chf|fr\.)/gi, ' ')
    .replace(/(?:€|eur|chf)\s*\d{1,4}(?:[.,]\d{1,2})?/gi, ' ')
    .replace(
      /(?<![\p{L}])(uhr|bis|und|von|am|um|ab|jeweils|eintritt|einlass|beginn|start|preis|kosten|beitrag|energieausgleich|termin|termine|datum|zeit|wann|kostenlos|gratis|frei|–|-|\/|&|\+|,|\.)(?![\p{L}])/giu,
      ' '
    );
  return tidy(rest) === '';
}

/** First meaningful line as title: `{ title, confident, line }` or null. */
export function findTitle(text) {
  const labelled = TITLE_LABEL.exec(text);
  if (labelled) {
    const t = tidy(withoutHashtags(stripEmojis(labelled[1])));
    if (t.length >= 3) return { title: t, confident: true, line: labelled[0].trim() };
  }
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 10);
  for (const line of lines) {
    if (LABEL.test(line) || GREETING.test(stripEmojis(line))) continue;
    if (/^[#@]/.test(line.trim()) && !/\s[^#@\s]/.test(line.trim())) continue;
    if (isPureFactsLine(line)) continue;
    const cleaned = tidy(stripDateTime(withoutHashtags(stripEmojis(line.replace(URL_RE, ' ')))));
    if (cleaned.length < 3 || !/\p{L}{2}/u.test(cleaned)) continue;
    const words = cleaned.split(/\s+/).length;
    const sentence = /[.!?]$/.test(cleaned) && words > 6;
    return { title: cleaned, confident: cleaned.length <= 80 && words <= 12 && !sentence, line };
  }
  return null;
}

/**
 * The description from the original text: the title line (when it is the first line) and pure
 * date / price lines removed, everything else as written (no rewording, no translation).
 * Hashtag blocks and "Link in Bio" are removed later by magicImportMap.cleanDescriptionText.
 */
export function buildDescription(text, titleLine) {
  const lines = text.split('\n');
  let firstContent = lines.findIndex((l) => l.trim());
  const out = [];
  lines.forEach((line, i) => {
    if (i === firstContent && titleLine && line.trim() === titleLine.trim()) return;
    if (line.trim() && isPureFactsLine(line)) return;
    out.push(line);
  });
  if (firstContent < 0) firstContent = 0;
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ── Places ────────────────────────────────────────────────────────────

const PLACE_LABEL =
  /^\s*(?:📍|📌|🏠|🗺️?)?\s*(?:ort|wo|adresse|address|location|treffpunkt|where|venue|veranstaltungsort|place)?\s*[:：]?\s*(.*)$/iu;
const STREET =
  /[\p{L}ß.-]+(?:straße|strasse|str\.|gasse|weg|platz|allee|ufer|steig|feld|dorf)\s*\d+[a-z]?|(?:^|\s)[\p{Lu}][\p{L}ß.-]+\s+\d{1,4}[a-z]?(?=\s*[,–-]|\s+\d{4})/u;

function placeLines(text) {
  return text.split('\n').filter((line) => {
    const l = line.trim();
    return (
      /^(?:📍|📌|🏠|🗺)/u.test(l) ||
      /^\s*(?:ort|wo|adresse|address|location|treffpunkt|where|venue|veranstaltungsort)\s*[:：]/i.test(
        l
      )
    );
  });
}

/**
 * Place names to look up in our list, in tiers (a sure tier decides): after a postal code,
 * in a place line ("Ort:", "📍"), after "in". Every tier is a list of strings.
 */
export function findPlaceCandidates(text) {
  const plain = stripEmojis(text);
  const tier1 = [];
  for (const m of plain.matchAll(
    /(?<!\d)(?:A-|AT-|D-|DE-|CH-|FL-)?(\d{4,5})\s+([\p{Lu}][\p{L}ß.-]+(?:\s+(?:im|am|an der|bei|ob der|in)\s+[\p{Lu}][\p{L}ß.-]+|[\s-][\p{Lu}][\p{L}ß.-]+)?)/gu
  )) {
    tier1.push(m[2].trim(), m[2].split(/[\s-]/)[0]);
  }
  const tier2 = [];
  for (const line of placeLines(text)) {
    const rest = PLACE_LABEL.exec(stripEmojis(line))?.[1] ?? '';
    for (const part of rest.split(/[,–|/()]|\s-\s/)) {
      // "Steinebach 7" is the street, not the place.
      if (/\d/.test(part)) continue;
      const p = part.replace(/\s+/g, ' ').trim();
      if (p.length >= 2) tier2.push(p);
    }
  }
  const tier3 = [];
  for (const m of plain.matchAll(
    /(?<![\p{L}])(?:in|im|bei|nahe|near|at)\s+([\p{Lu}][\p{L}ß.-]+(?:[\s-](?:im|am|an der|bei)?\s?[\p{Lu}][\p{L}ß.-]+)?)/gu
  )) {
    const name = m[1].replace(/[.,;:!?]+$/, '').trim();
    tier3.push(name, ...name.split(/[\s-]/));
  }
  // Short segments of a line that also holds the date or time: "Sa, 14.3., 19 Uhr, Dornbirn".
  const tier4 = [];
  for (const line of plain.split('\n')) {
    if (!/\d{1,2}\.\d{1,2}\.|\d{1,2}(?::\d{2})?\s*uhr/i.test(line)) continue;
    for (const part of line.split(/[,|·•]|\s[–-]\s/)) {
      const p = part.trim();
      if (p.length < 3 || WEEKDAY_MAP.has(p.toLowerCase().replace(/\.$/, ''))) continue;
      if (/^[\p{Lu}][\p{L}ß.-]+(?:\s[\p{Lu}][\p{L}ß.-]+){0,2}$/u.test(p)) tier4.push(p);
    }
  }
  return [tier1, tier2, tier3, tier4].map((t) => [...new Set(t.filter((x) => x.length >= 2))]);
}

/** "Le Studio, Steinebach 7 - Dornbirn" from a place line or a line with a street. */
export function findAddress(text) {
  for (const line of placeLines(text)) {
    const rest = tidy(PLACE_LABEL.exec(stripEmojis(line))?.[1] ?? '');
    // "Wo: Dornbirn" is only the Ort, no address.
    const justTown = !/[\d,]/.test(rest) && rest.split(/\s+/).length <= 2;
    if (rest.length >= 3 && rest.length <= 300 && !HAS_URL.test(rest) && !justTown) return rest;
  }
  for (const line of text.split('\n')) {
    const plain = tidy(stripEmojis(line));
    if (plain.length > 120 || LABEL.test(plain)) continue;
    if (/(?:straße|strasse|str\.|gasse|weg|platz|allee)\s*\d+/iu.test(plain)) return plain;
  }
  return null;
}

// ── Organizer ─────────────────────────────────────────────────────────

const ORGANIZER =
  /^\s*(?:(?:veranstalter(?::in|in)?|organizer|organisiert von|hosted by|leitung|facilitator|referent(?:in)?|kursleitung|anleitung)\s*[:：-]?|(?:mit|with|host)\s*[:：])\s*(.{2,80})$/im;

function findOrganizer(text) {
  const m = ORGANIZER.exec(text);
  if (!m) return null;
  const name = tidy(withoutHashtags(stripEmojis(m[1])).replace(URL_RE, ' ').replace(EMAIL_RE, ' '));
  return name.length >= 2 && name.split(/\s+/).length <= 6 ? name : null;
}

// ── The whole text ────────────────────────────────────────────────────

function pickTime(times, dateIndex) {
  const usable = times.filter((t) => !t.doors);
  const pool = usable.length ? usable : times;
  if (!pool.length) return null;
  if (dateIndex == null) return pool[0];
  // The first time after the date, else the first one at all.
  return pool.find((t) => t.index >= dateIndex) ?? pool[0];
}

function resolveToken(token, notBefore) {
  if (token.iso) return { date: token.iso };
  return resolveDayMonth(token.day, token.month, {
    notBefore,
    weekday: token.weekday ?? null,
    year: token.year ?? null,
  });
}

/**
 * The event of a free text (post, message, OCR text). `today` is YYYY-MM-DD (Vienna).
 * `source: 'page'` reads a whole web page more carefully (no list of single dates, no title
 * from the first line). Returns `{ fields, eventFound }`.
 */
export function parseEventText(raw, { today = todayInVienna(), source = 'text' } = {}) {
  const text = normalizeText(raw).trim();
  const fields = {};
  if (!text) return { fields, eventFound: false };
  const lower = text.toLowerCase();

  // Title and description
  const titleFound = source === 'page' ? null : findTitle(text);
  if (titleFound) {
    fields.title = titleFound.confident ? high(titleFound.title) : low(titleFound.title);
  }
  const description = buildDescription(text, titleFound?.line);
  if (description && source !== 'page') fields.description = high(description);

  // Dates
  const recurrence = findRecurrence(text);
  const tokens = findDateTokens(text, today);
  // Deadlines ("Anmeldung bis 10.3.", "Frühbucher bis") are no event dates.
  const deadline = (t) =>
    /(anmeld|anmeldeschluss|frühbucher|fruehbucher|early ?bird|deadline|spätestens|buchbar bis|register by)/i.test(
      lineAt(text, t.index)
    );
  const untilToken = (t) =>
    /(?:^|[^\p{L}])(?:bis|until|till|bis zum|bis einschließlich)\s*(?:zum\s+|einschließlich\s+|inkl\.?\s+)?(?:\p{L}{2,10}\.?,?\s*)?$/iu.test(
      lower.slice(Math.max(0, t.index - 28), t.index)
    );
  let candidates = tokens.filter((t) => !deadline(t));
  if (!candidates.length) candidates = tokens;

  let date = null;
  let dateHint = null;
  let endDate = null;
  let recurrenceEnd = null;
  let customDates = [];
  const dateIndex = candidates[0]?.index ?? null;

  if (candidates.length) {
    const firstIdx = candidates.findIndex((t) => !(recurrence && untilToken(t) && !t.rangeTo));
    const start = candidates[firstIdx >= 0 ? firstIdx : 0];
    const resolved = resolveToken(start, today);
    if (resolved) {
      date = resolved.date;
      dateHint = resolved.hint ?? null;
    }
    const startPos = candidates.indexOf(start);
    const next = candidates[startPos + 1];
    if (start.rangeTo && next && date) {
      // "14.–16.3.": the second day belongs to the first.
      const end = resolveDayMonth(next.day, next.month, { notBefore: date, year: next.year });
      if (end && end.date > date && daysBetween(date, end.date) <= 31) {
        if (recurrence) recurrenceEnd = end.date;
        else endDate = end.date;
      }
    } else if (next && date && untilToken(next)) {
      const end = resolveToken(next, date);
      if (end && end.date > date) {
        if (recurrence) recurrenceEnd = end.date;
        else if (daysBetween(date, end.date) <= 31) endDate = end.date;
      }
    }
    // Several single dates and no rhythm: "7.12., 14.12., 11.1." -> custom dates.
    if (!recurrence && !endDate && source !== 'page') {
      const singles = candidates.filter((t) => !t.rangeTo && !untilToken(t) && !t.weekdayOnly);
      if (singles.length >= 2) {
        const all = [];
        let notBefore = today;
        for (const t of singles) {
          const r = t.iso
            ? { date: t.iso }
            : resolveDayMonth(t.day, t.month, { notBefore, year: t.year });
          if (r?.date) {
            all.push(r.date);
            notBefore = r.date;
          }
        }
        const unique = [...new Set(all)].filter((d) => d >= today).sort();
        if (unique.length >= 2) {
          date = unique[0];
          dateHint = null;
          customDates = unique.slice(1);
        }
      }
    }
  } else if (recurrence) {
    // "Jeden Montag": the next such day.
    if (recurrence.kind === 'monthlyWeekday' && recurrence.weekday != null) {
      date = nextNthWeekdayOfMonth(today, recurrence.weekday, recurrence.nth);
    } else if (recurrence.weekday != null) {
      date = nextWeekday(today, recurrence.weekday);
    }
  }

  // "Jeden Montag ... bis 20.12." when the only date is the end of the series.
  if (
    recurrence &&
    candidates.length === 1 &&
    untilToken(candidates[0]) &&
    !candidates[0].rangeTo
  ) {
    const startDay =
      recurrence.kind === 'monthlyWeekday' && recurrence.weekday != null
        ? nextNthWeekdayOfMonth(today, recurrence.weekday, recurrence.nth)
        : recurrence.weekday != null
          ? nextWeekday(today, recurrence.weekday)
          : null;
    if (startDay) {
      date = startDay;
      dateHint = null;
      const end = resolveToken(candidates[0], startDay);
      recurrenceEnd = end && end.date > startDay ? end.date : null;
    }
  }

  if (date) fields.date = high(date, dateHint);
  if (endDate) fields.endDate = high(endDate);
  if (recurrence) {
    if (
      recurrence.kind === 'monthlyWeekday' &&
      date &&
      recurrence.weekday != null &&
      weekdayOf(date) !== recurrence.weekday
    ) {
      // The date does not fit the rhythm: only a weak guess.
      fields.recurrence = low(recurrence.kind);
    } else {
      fields.recurrence = high(recurrence.kind);
    }
    if (recurrenceEnd) fields.recurrenceEndDate = high(recurrenceEnd);
  } else if (customDates.length) {
    fields.recurrence = high('custom');
    fields.customDates = high(customDates);
  }

  // Times
  const times = findTimeTokens(text);
  const time = pickTime(times, dateIndex);
  if (time) {
    fields.time = high(time.start);
    if (time.endTime) fields.endTime = high(time.endTime);
  }

  // Price
  const price = findPrice(text);
  if (price?.type) {
    fields.priceType = high(price.type);
    if (price.type === 'fee') {
      fields.price = high(price.price);
      if (price.priceMax) fields.priceMax = high(price.priceMax);
      if (price.unit) fields.priceUnit = high(price.unit);
      if (price.currency) fields.currency = high(price.currency);
      if (price.firstUnitFree) fields.firstUnitFree = high(true);
    }
  } else if (price?.firstUnitFree) {
    fields.firstUnitFree = high(true);
  }

  // Links, registration, contact
  const links = findLinks(text);
  const contacts = findContacts(text);
  const bookingLink = links.find((l) => l.booking && !l.social && !l.meeting);
  const registrationContact = contacts.find((c) => c.registration);
  if (bookingLink) fields.registration = high(bookingLink.url);
  else if (registrationContact) fields.registration = high(registrationContact.value);
  const pageLink = links.find((l) => !l.social && !l.meeting && l !== bookingLink);
  if (pageLink) fields.link = high(pageLink.url);
  const contact =
    contacts.find((c) => c.contact && !c.registration) ??
    contacts.find((c) => !c.registration) ??
    registrationContact;
  if (contact) fields.contact = high(contact.value);

  // Instagram names: only ever offered.
  const handles = findInstagramHandles(text);
  if (handles.length) fields.instagramHandles = high(handles);

  // Organizer: only with a clear label.
  const organizer = findOrganizer(text);
  if (organizer) fields.organizer = high(organizer);

  // Place
  const address = findAddress(text);
  const placeCandidates = findPlaceCandidates(text);
  const hasPlace =
    Boolean(address) || placeCandidates[0].length > 0 || placeCandidates[1].length > 0;
  const online = ONLINE.test(lower) || links.some((l) => l.meeting);
  if (online && !hasPlace) fields.isOnline = high(true);
  if (!fields.isOnline) {
    if (address) fields.address = high(address);
    if (placeCandidates.some((t) => t.length)) fields.city = high(placeCandidates);
  }

  // Category: only a clear keyword (title first, else one single category in the text).
  const category = clearCategory(fields.title?.value ?? '', text);
  if (category) fields.category = high(category);

  const eventFound = Boolean(fields.date || fields.time || fields.title?.confidence === 'high');
  return { fields, eventFound };
}

function mergeVotes(...maps) {
  const total = new Map();
  for (const votes of maps) for (const [k, n] of votes) total.set(k, (total.get(k) ?? 0) + n);
  return [...total.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * The category a text clearly stands for: by the title, else by the short `extras` (Open Graph
 * title / description: one single category), else by the body when one category clearly
 * outnumbers the others (at least twice as often as the runner-up).
 */
export function clearCategory(title, body = '', extras = []) {
  const byTitle = title ? matchCategory('', title) : null;
  if (byTitle) return byTitle;
  const fromExtras = mergeVotes(...extras.map((e) => categoryVotes(e)));
  if (fromExtras.length === 1) return fromExtras[0][0];
  const ranked = mergeVotes(categoryVotes(body));
  if (ranked.length === 1) return ranked[0][0];
  if (ranked.length > 1 && ranked[0][1] >= ranked[1][1] * 2) return ranked[0][0];
  return null;
}

/** The most named category of all texts, or null: only ever a suggestion, never filled in. */
export function likelyCategory(title, ...texts) {
  const ranked = mergeVotes(categoryVotes(title), ...texts.map((t) => categoryVotes(t)));
  return ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1])
    ? ranked[0][0]
    : null;
}

// ── Fetched pages (JSON-LD, Open Graph, page text) ────────────────────

function isoParts(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(value ?? ''));
  if (!m || !validYmd(+m[1], +m[2], +m[3])) return null;
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] ? `${m[4]}:${m[5]}` : null };
}

/** A schema.org Event (as the callable reduced it) -> fields. */
export function fieldsFromJsonLd(event) {
  const fields = {};
  if (!event || typeof event !== 'object') return fields;
  if (event.name) fields.title = high(tidy(stripEmojis(event.name)));
  if (event.description) fields.description = high(event.description);
  const start = isoParts(event.startDate);
  if (start) {
    fields.date = high(start.date);
    if (start.time && start.time !== '00:00') fields.time = high(start.time);
  }
  const end = isoParts(event.endDate);
  if (end && start) {
    if (end.date > start.date) fields.endDate = high(end.date);
    if (
      end.time &&
      end.time !== '00:00' &&
      (end.date > start.date || end.time > (start.time ?? ''))
    ) {
      fields.endTime = high(end.time);
    }
  }
  const loc = event.location ?? {};
  const mode = String(event.eventAttendanceMode ?? '');
  if (loc.virtual || /OnlineEventAttendanceMode/.test(mode)) {
    fields.isOnline = high(true);
  } else {
    const parts = [
      loc.name,
      loc.streetAddress,
      [loc.postalCode, loc.addressLocality].filter(Boolean).join(' '),
    ]
      .map((p) => String(p ?? '').trim())
      .filter(Boolean)
      .filter((p, i, arr) => arr.indexOf(p) === i);
    if (parts.length) fields.address = high(parts.join(', '));
    const towns = [loc.addressLocality, loc.name].filter(Boolean);
    if (towns.length) fields.city = high([towns, [], [], []]);
  }
  if (event.organizer) fields.organizer = high(String(event.organizer));
  const offers = Array.isArray(event.offers) ? event.offers : [];
  const priced = offers
    .map((o) => ({
      price: money(o.price ?? o.lowPrice),
      max: money(o.highPrice),
      currency: String(o.priceCurrency ?? '').toUpperCase(),
      url: o.url,
    }))
    .filter((o) => o.price != null);
  if (event.isAccessibleForFree === true || (priced.length && priced.every((o) => o.price === 0))) {
    fields.priceType = high('free');
  } else if (priced.length) {
    const prices = priced.map((o) => o.price).filter((p) => p > 0);
    const min = Math.min(...prices);
    const max = Math.max(...priced.map((o) => o.max ?? o.price));
    fields.priceType = high('fee');
    fields.price = high(min);
    if (max > min) fields.priceMax = high(max);
    if (priced[0].currency === 'CHF') fields.currency = high('CHF');
  }
  const ticketUrl = offers.find((o) => o.url)?.url;
  if (ticketUrl) fields.registration = high(ticketUrl);
  if (event.url) fields.link = high(event.url);
  return fields;
}

const SITE_SUFFIX = /\s*(?:[|–—·•»]|\s-\s)\s*[^|–—·•»]{2,60}$/u;

/** Open Graph title without the site name ("Kakao-Zeremonie | Le Studio" -> "Kakao-Zeremonie"). */
export function cleanPageTitle(title, siteName = '') {
  let t = tidy(stripEmojis(String(title ?? '')));
  if (
    siteName &&
    t.toLowerCase().endsWith(siteName.toLowerCase()) &&
    t.length > siteName.length + 3
  ) {
    t = tidy(t.slice(0, t.length - siteName.length));
  } else if (SITE_SUFFIX.test(t) && t.replace(SITE_SUFFIX, '').length >= 6) {
    t = tidy(t.replace(SITE_SUFFIX, ''));
  }
  return t;
}

/** First non-empty value per field, sure ones before unsure ones (earlier sets win). */
export function mergeFields(...sets) {
  const out = {};
  for (const set of sets) {
    for (const [key, field] of Object.entries(set ?? {})) {
      if (!field) continue;
      const current = out[key];
      if (!current || (current.confidence !== 'high' && field.confidence === 'high'))
        out[key] = field;
    }
  }
  return out;
}

const GENERIC_DESCRIPTION =
  /\bauf (?:eversports|meetup|eventbrite)\b.{0,40}\ban[.!]|tausende (?:klassen|kurse)|thousands of (?:classes|activities)/i;
const BOOKING_PLATFORM =
  /^https?:\/\/(?:[\w-]+\.)*(?:eversports|bookingkit|yogaeasy|eventbrite|meetup|fienta|ticketino|eventfrog)\./i;

/**
 * A page from the callable (`{ url, jsonLd, openGraph, pageText, images }`) -> fields: JSON-LD
 * first, then Open Graph / meta, then the page text (read carefully, `source: 'page'`).
 */
export function fieldsFromPage(page, { today = todayInVienna() } = {}) {
  if (!page) return { fields: {}, eventFound: false };
  const events = Array.isArray(page.jsonLd) ? page.jsonLd : [];
  const upcoming = events.find((e) => (isoParts(e.startDate)?.date ?? '') >= today) ?? events[0];
  const fromJsonLd = fieldsFromJsonLd(upcoming);
  const og = page.openGraph ?? {};
  const fromOg = {};
  const ogTitle = cleanPageTitle(og.title, og.siteName);
  if (ogTitle) fromOg.title = ogTitle.length <= 80 ? high(ogTitle) : low(ogTitle);
  // The advert text of a platform ("Sieh dir diese Yoga-Aktivität auf Eversports an …") says
  // nothing about this event: no description, but it still names the kind of event.
  const genericDescription = GENERIC_DESCRIPTION.test(og.description ?? '');
  if (og.description && !genericDescription) fromOg.description = high(og.description);
  const fromText = parseEventText(page.pageText ?? '', { today, source: 'page' }).fields;
  // A long page text says little about where the description starts: only a weak guess.
  if (!fromJsonLd.description && !fromOg.description && !genericDescription && page.pageText) {
    fromText.description = page.pageText.length <= 3000 ? high(page.pageText) : low(page.pageText);
  }
  const fields = mergeFields(fromJsonLd, fromOg, fromText);
  // Category: title, then the short texts of the page (also the platform's advert text), then
  // the body; an unclear one is only a weak guess (the preview offers it as a suggestion).
  const shortTexts = [og.title, og.description, upcoming?.name, upcoming?.description].filter(
    Boolean
  );
  const category = clearCategory(fields.title?.value ?? '', page.pageText ?? '', shortTexts);
  if (category) fields.category = high(category);
  else {
    const guess = likelyCategory(fields.title?.value ?? '', ...shortTexts, page.pageText ?? '');
    if (guess) fields.category = low(guess);
    else delete fields.category;
  }
  // The page itself is the "Link" unless it named its own.
  if (!fields.link && page.url) fields.link = high(page.url);
  if (page.url && BOOKING_PLATFORM.test(page.url) && !fields.registration) {
    // On a booking platform the page itself is where people sign up.
    fields.registration = high(page.url);
    delete fields.link;
  }
  if (fields.registration && fields.link && fields.registration.value === fields.link.value) {
    delete fields.registration;
  }
  const eventFound = Boolean(upcoming || fields.date || fields.title?.confidence === 'high');
  return { fields, eventFound };
}
