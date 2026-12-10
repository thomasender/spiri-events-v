// Pure logic for the weekly release notes (`release_notes/{weekId}`, admin tab
// "Was ist neu?", docs/release-notes.md): week id and period (Friday 15:00
// Europe/Vienna to Friday 15:00), validation of the JSON the routine posts,
// the secrets filter and the mail texts. No Firebase imports, so it is
// unit-testable (tests/lib/releaseNotes.spec.ts). The HTTP function lives in
// releaseNotes.ts.

import { createHash, timingSafeEqual } from 'node:crypto';

export const RELEASE_NOTES_COLLECTION = 'release_notes';

/** The groups of a report, in the order the tab and the mail show them. */
export const RELEASE_NOTE_GROUPS = [
  'Neu',
  'Verbessert',
  'Behoben',
  'Aus Trello: erledigt',
  'Aus Trello: archiviert – nicht umgesetzt',
  'Wichtig für dich',
] as const;

export type ReleaseNoteGroup = (typeof RELEASE_NOTE_GROUPS)[number];

export const EMPTY_WEEK_TEXT = 'Diese Woche gab es keine Änderungen.';
export const BACKFILL_SUBJECT = 'Release Notes: Rückblick auf die letzten 2 Monate';

export const LIMITS = {
  summary: 600,
  title: 200,
  detail: 1500,
  items: 40,
  overview: 1500,
  /** Two months of weeks, plus a little slack. */
  backfillReports: 12,
} as const;

export interface ReleaseNoteItem {
  group: ReleaseNoteGroup;
  title: string;
  details: { was: string; wo: string; tun: string };
  trelloUrl?: string;
}

export interface ReleaseNoteReport {
  weekId: string;
  /** The Friday the period ends on, YYYY-MM-DD (Vienna date). */
  weekEnding: string;
  periodStart: Date;
  periodEnd: Date;
  summary: string;
  items: ReleaseNoteItem[];
  empty: boolean;
}

export type IngestRequest =
  | { mode: 'weekly'; reports: [ReleaseNoteReport] }
  | { mode: 'backfill'; reports: ReleaseNoteReport[]; overview: string };

export type ValidationResult =
  { ok: true; value: IngestRequest; redactions: number } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Week id and period (Friday 15:00 Europe/Vienna, incl. summer time)
// ---------------------------------------------------------------------------

const TIME_ZONE = 'Europe/Vienna';
const DAY_MS = 24 * 60 * 60 * 1000;
const CUTOFF_HOUR = 15;

const viennaParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function wallClock(instant: number): {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
  s: number;
} {
  const parts: Record<string, number> = {};
  for (const p of viennaParts.formatToParts(new Date(instant))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return {
    y: parts.year,
    m: parts.month,
    d: parts.day,
    h: parts.hour,
    min: parts.minute,
    s: parts.second,
  };
}

/** Vienna's offset from UTC (ms) at an instant: +1 h in winter, +2 h in summer. */
function viennaOffset(instant: number): number {
  const w = wallClock(instant);
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s) - Math.floor(instant / 1000) * 1000;
}

/** The instant of a Vienna wall-clock time (no DST gap/overlap at 15:00). */
export function viennaTimeToUtc(y: number, m: number, d: number, hour: number): Date {
  const wall = Date.UTC(y, m - 1, d, hour);
  const first = wall - viennaOffset(wall);
  return new Date(wall - viennaOffset(first));
}

function parseIsoDate(value: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return { y, m, d };
}

function isoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** ISO 8601 week id of a calendar date, e.g. 2026-12-11 -> "2026-W50". */
export function isoWeekId(date: string): string {
  const p = parseIsoDate(date);
  if (!p) throw new Error(`invalid date: ${date}`);
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const weekday = day.getUTCDay() || 7;
  // The Thursday of this week decides the year.
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** True for a YYYY-MM-DD that is a real date and a Friday. */
export function isFriday(date: string): boolean {
  const p = parseIsoDate(date);
  return !!p && new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() === 5;
}

/**
 * Period of the report that ends on the given Friday: the Friday before,
 * 15:00 Vienna, up to this Friday 15:00 Vienna. Across the change to or from
 * summer time the week is 167 or 169 hours long.
 */
export function reportPeriod(weekEnding: string): {
  weekId: string;
  weekEnding: string;
  periodStart: Date;
  periodEnd: Date;
} {
  const p = parseIsoDate(weekEnding);
  if (!p || !isFriday(weekEnding)) throw new Error(`not a Friday: ${weekEnding}`);
  const prev = new Date(Date.UTC(p.y, p.m - 1, p.d) - 7 * DAY_MS);
  return {
    weekId: isoWeekId(weekEnding),
    weekEnding,
    periodStart: viennaTimeToUtc(
      prev.getUTCFullYear(),
      prev.getUTCMonth() + 1,
      prev.getUTCDate(),
      CUTOFF_HOUR
    ),
    periodEnd: viennaTimeToUtc(p.y, p.m, p.d, CUTOFF_HOUR),
  };
}

/**
 * The Friday (YYYY-MM-DD) of the report that is due at `now`: the latest
 * Friday 15:00 Vienna at or before `now`. A run up to one hour early (14:00)
 * still counts as this Friday's report.
 */
export function currentWeekEnding(now: Date, earlyToleranceMs = 60 * 60 * 1000): string {
  const shifted = now.getTime() + earlyToleranceMs;
  const w = wallClock(shifted);
  const today = new Date(Date.UTC(w.y, w.m - 1, w.d));
  const back = (today.getUTCDay() - 5 + 7) % 7;
  let friday = new Date(today.getTime() - back * DAY_MS);
  const end = viennaTimeToUtc(
    friday.getUTCFullYear(),
    friday.getUTCMonth() + 1,
    friday.getUTCDate(),
    CUTOFF_HOUR
  );
  if (end.getTime() > shifted) friday = new Date(friday.getTime() - 7 * DAY_MS);
  return isoDate(friday.getUTCFullYear(), friday.getUTCMonth() + 1, friday.getUTCDate());
}

/** "11.12.2026" for a Vienna date string. */
export function formatGermanDate(date: string): string {
  const p = parseIsoDate(date);
  if (!p) return date;
  return `${p.d}.${p.m}.${p.y}`;
}

/** Start date (the Friday before) and end date of a report, as German dates. */
export function periodLabel(weekEnding: string): { from: string; to: string } {
  const p = parseIsoDate(weekEnding);
  if (!p) return { from: weekEnding, to: weekEnding };
  const prev = new Date(Date.UTC(p.y, p.m - 1, p.d) - 7 * DAY_MS);
  return {
    from: formatGermanDate(
      isoDate(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate())
    ),
    to: formatGermanDate(weekEnding),
  };
}

export function weeklySubject(weekEnding: string): string {
  const { from, to } = periodLabel(weekEnding);
  return `Was ist neu? – Woche vom ${from} bis ${to}`;
}

// ---------------------------------------------------------------------------
// Secrets filter
// ---------------------------------------------------------------------------

const ALLOWED_LINK_HOSTS = ['trello.com', 'thetribe.at'];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const EMAIL_TEST_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
// Known key prefixes (GitHub, OpenAI/Anthropic, Google, Mailgun, Stripe, Slack,
// Mollie), "Bearer <x>", JWTs and any long random-looking run of characters.
const TOKEN_RES = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(?:gh[pousr]_|github_pat_|sk-|sk_live_|sk_test_|pk_live_|rk_live_|xox[abpr]-|AIza|key-|live_|test_)[A-Za-z0-9_-]{8,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g,
  /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g,
];
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g;
const PASSWORD_RE = /\b(passwor[dt]|kennwort|password|passwd|pwd)\s*[:=]\s*\S+/gi;

export const REDACTED = '[entfernt]';
export const LINK_REMOVED = '[Link entfernt]';

function isAllowedLink(raw: string): boolean {
  try {
    const url = new URL(/^www\./i.test(raw) ? `https://${raw}` : raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return ALLOWED_LINK_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * Removes what must never be in a report or mail: e-mail addresses, keys and
 * tokens, passwords, IP addresses and links other than trello.com and
 * thetribe.at. Returns the cleaned text and how many things were removed.
 */
export function redactSecrets(text: string): { text: string; count: number } {
  let count = 0;
  const hit = (replacement: string) => () => {
    count += 1;
    return replacement;
  };
  let out = text.replace(PASSWORD_RE, (_m, word: string) => {
    count += 1;
    return `${word}: ${REDACTED}`;
  });
  // Links first, so a token inside a foreign URL goes with the whole link and
  // an allowed link is not cut into pieces by the token patterns below.
  const kept: string[] = [];
  out = out.replace(URL_RE, (raw) => {
    const trimmed = raw.replace(/[.,;:!?]+$/, '');
    const tail = raw.slice(trimmed.length);
    if (isAllowedLink(trimmed) && !EMAIL_TEST_RE.test(trimmed)) {
      kept.push(trimmed);
      return `\u0000${kept.length - 1}\u0000${tail}`;
    }
    count += 1;
    return `${LINK_REMOVED}${tail}`;
  });
  out = out.replace(EMAIL_RE, hit(REDACTED));
  for (const re of TOKEN_RES) out = out.replace(re, hit(REDACTED));
  out = out.replace(IPV4_RE, hit(REDACTED));
  out = out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)]);
  return { text: out, count };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const TRELLO_CARD_RE = /^https:\/\/trello\.com\/c\/[A-Za-z0-9]{6,12}(?:\/[A-Za-z0-9%._~-]*)?$/;

function normalizeGroup(value: unknown): ReleaseNoteGroup | null {
  if (typeof value !== 'string') return null;
  const normalized = value
    .trim()
    .replace(/\s+[-–—]\s+/g, ' – ')
    .replace(/\s+/g, ' ');
  return (RELEASE_NOTE_GROUPS as readonly string[]).includes(normalized)
    ? (normalized as ReleaseNoteGroup)
    : null;
}

class Invalid extends Error {}

function text(
  value: unknown,
  field: string,
  max: number,
  counter: { n: number },
  { required = true } = {}
): string {
  if (value == null && !required) return '';
  if (typeof value !== 'string') throw new Invalid(`${field} must be a string`);
  const trimmed = value.replace(/\r\n?/g, '\n').trim();
  if (required && !trimmed) throw new Invalid(`${field} is required`);
  if (trimmed.length > max) throw new Invalid(`${field} is longer than ${max} characters`);
  const { text: clean, count } = redactSecrets(trimmed);
  counter.n += count;
  return clean;
}

function parseItem(raw: unknown, at: string, counter: { n: number }): ReleaseNoteItem {
  if (!raw || typeof raw !== 'object') throw new Invalid(`${at} must be an object`);
  const r = raw as Record<string, unknown>;
  const group = normalizeGroup(r.group);
  if (!group) {
    throw new Invalid(`${at}.group must be one of: ${RELEASE_NOTE_GROUPS.join(', ')}`);
  }
  const d = r.details;
  if (!d || typeof d !== 'object') throw new Invalid(`${at}.details must be an object`);
  const details = d as Record<string, unknown>;
  const item: ReleaseNoteItem = {
    group,
    title: text(r.title, `${at}.title`, LIMITS.title, counter),
    details: {
      was: text(details.was, `${at}.details.was`, LIMITS.detail, counter),
      wo: text(details.wo, `${at}.details.wo`, LIMITS.detail, counter),
      tun: text(details.tun, `${at}.details.tun`, LIMITS.detail, counter),
    },
  };
  if (r.trelloUrl != null && r.trelloUrl !== '') {
    if (typeof r.trelloUrl !== 'string' || !TRELLO_CARD_RE.test(r.trelloUrl.trim())) {
      throw new Invalid(`${at}.trelloUrl must be a https://trello.com/c/... card link`);
    }
    item.trelloUrl = r.trelloUrl.trim();
  }
  return item;
}

function parseReport(
  raw: unknown,
  at: string,
  counter: { n: number },
  now: Date,
  defaultWeekEnding?: string
): ReleaseNoteReport {
  if (!raw || typeof raw !== 'object') throw new Invalid(`${at} must be an object`);
  const r = raw as Record<string, unknown>;
  const weekEnding = r.weekEnding == null ? defaultWeekEnding : r.weekEnding;
  if (typeof weekEnding !== 'string' || !isFriday(weekEnding)) {
    throw new Invalid(`${at}.weekEnding must be a Friday as YYYY-MM-DD`);
  }
  if (reportPeriod(weekEnding).periodEnd.getTime() > now.getTime() + DAY_MS) {
    throw new Invalid(`${at}.weekEnding lies in the future`);
  }
  if (!Array.isArray(r.items)) throw new Invalid(`${at}.items must be an array`);
  if (r.items.length > LIMITS.items) {
    throw new Invalid(`${at}.items has more than ${LIMITS.items} entries`);
  }
  const items = r.items.map((item, i) => parseItem(item, `${at}.items[${i}]`, counter));
  // Fixed group order; inside a group the routine's order stays.
  items.sort((a, b) => RELEASE_NOTE_GROUPS.indexOf(a.group) - RELEASE_NOTE_GROUPS.indexOf(b.group));
  const empty = items.length === 0;
  const summary = empty
    ? text(r.summary, `${at}.summary`, LIMITS.summary, counter, { required: false }) ||
      EMPTY_WEEK_TEXT
    : text(r.summary, `${at}.summary`, LIMITS.summary, counter);
  return { ...reportPeriod(weekEnding), summary, items, empty };
}

/**
 * Checks and cleans the JSON the routine posts. Shape:
 * `{ mode: 'weekly', report: {...} }` or
 * `{ mode: 'backfill', reports: [{...}, ...], overview: '3-5 Sätze' }`,
 * a report being `{ weekEnding: 'YYYY-MM-DD' (Friday), summary, items: [...] }`.
 * A weekly report without weekEnding is this week's (currentWeekEnding).
 */
export function validateIngestRequest(body: unknown, now: Date = new Date()): ValidationResult {
  const counter = { n: 0 };
  try {
    if (!body || typeof body !== 'object') throw new Invalid('body must be a JSON object');
    const b = body as Record<string, unknown>;
    if (b.mode === 'weekly') {
      const report = parseReport(b.report, 'report', counter, now, currentWeekEnding(now));
      return { ok: true, value: { mode: 'weekly', reports: [report] }, redactions: counter.n };
    }
    if (b.mode === 'backfill') {
      if (!Array.isArray(b.reports) || b.reports.length === 0) {
        throw new Invalid('reports must be a non-empty array');
      }
      if (b.reports.length > LIMITS.backfillReports) {
        throw new Invalid(`reports has more than ${LIMITS.backfillReports} entries`);
      }
      const reports = b.reports.map((r, i) => parseReport(r, `reports[${i}]`, counter, now));
      const ids = new Set(reports.map((r) => r.weekId));
      if (ids.size !== reports.length) throw new Invalid('reports contains a week twice');
      const overview = text(b.overview, 'overview', LIMITS.overview, counter);
      reports.sort((a, b2) => b2.periodEnd.getTime() - a.periodEnd.getTime());
      return { ok: true, value: { mode: 'backfill', reports, overview }, redactions: counter.n };
    }
    throw new Invalid("mode must be 'weekly' or 'backfill'");
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, error: err.message };
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Mails
// ---------------------------------------------------------------------------

export interface MailContent {
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function paragraph(value: string): string {
  return `<p>${escapeHtml(value).replace(/\n/g, '<br>')}</p>`;
}

function detailsLine(link: string): { text: string; html: string } {
  return {
    text: `Alle Details findest du hier: ${link}`,
    html: `<p>Alle Details findest du hier: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
  };
}

/** Link to the admin tab, on the site of the project the function runs in. */
export function releaseNotesLink(siteOrigin: string): string {
  return `${siteOrigin.replace(/\/+$/, '')}/admin?tab=releasenotes`;
}

/** Weekly mail: summary, one line per change (no details), link to the tab. */
export function buildWeeklyMail(report: ReleaseNoteReport, link: string): MailContent {
  const subject = weeklySubject(report.weekEnding);
  const textParts = [subject, '', report.summary];
  const htmlParts = [`<h2>${escapeHtml(subject)}</h2>`, paragraph(report.summary)];
  if (report.empty) {
    if (report.summary !== EMPTY_WEEK_TEXT) {
      textParts.push('', EMPTY_WEEK_TEXT);
      htmlParts.push(paragraph(EMPTY_WEEK_TEXT));
    }
  } else {
    for (const group of RELEASE_NOTE_GROUPS) {
      const items = report.items.filter((item) => item.group === group);
      if (items.length === 0) continue;
      textParts.push('', group, ...items.map((item) => `- ${item.title}`));
      htmlParts.push(
        `<h3>${escapeHtml(group)}</h3>`,
        `<ul>${items.map((item) => `<li>${escapeHtml(item.title)}</li>`).join('')}</ul>`
      );
    }
  }
  const footer = detailsLine(link);
  textParts.push('', footer.text);
  htmlParts.push(footer.html);
  return { subject, text: textParts.join('\n'), html: htmlParts.join('\n') };
}

/** The single mail of the one-time look back over the last two months. */
export function buildBackfillMail(overview: string, link: string): MailContent {
  const footer = detailsLine(link);
  return {
    subject: BACKFILL_SUBJECT,
    text: [overview, '', footer.text].join('\n'),
    html: [paragraph(overview), footer.html].join('\n'),
  };
}

export interface MailFailure {
  email: string;
  error: string;
}

export interface MailResult {
  sentTo: string[];
  failed: MailFailure[];
}

/**
 * Sends to each address on its own, so one bad address does not stop the
 * others; every failure is kept for the hint on top of the tab.
 */
export async function sendToEach(
  recipients: string[],
  send: (to: string) => Promise<unknown>
): Promise<MailResult> {
  const result: MailResult = { sentTo: [], failed: [] };
  const seen = new Set<string>();
  for (const raw of recipients) {
    const to = raw.trim();
    const key = to.toLowerCase();
    if (!to || seen.has(key)) continue;
    seen.add(key);
    try {
      await send(to);
      result.sentTo.push(to);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      result.failed.push({ email: to, error: message.slice(0, 200) });
    }
  }
  return result;
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Constant-time check of `Authorization: Bearer <token>`; false while no token is set. */
export function isAuthorized(header: unknown, expected: string | undefined): boolean {
  if (!expected || typeof header !== 'string') return false;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;
  return timingSafeEqual(sha256(match[1].trim()), sha256(expected));
}
