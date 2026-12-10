// Helpers of the Super-Admin tab "Was ist neu?" (release_notes/{weekId},
// docs/release-notes.md). The reports are plain JSON written by the HTTP
// function ingestReleaseNote; the tab builds every element itself, it never
// renders HTML from the database.

/** Same order as RELEASE_NOTE_GROUPS in functions/src/releaseNotesLogic.ts. */
export const RELEASE_NOTE_GROUPS = [
  'Neu',
  'Verbessert',
  'Behoben',
  'Aus Trello: erledigt',
  'Aus Trello: archiviert – nicht umgesetzt',
  'Wichtig für dich',
];

export const EMPTY_WEEK_TEXT = 'Diese Woche gab es keine Änderungen.';

const DAY_MS = 24 * 60 * 60 * 1000;

function germanDate(y, m, d) {
  return `${d}.${m}.${y}`;
}

/** "Woche vom 4.12.2026 bis 11.12.2026" from the report's Friday (YYYY-MM-DD). */
export function reportPeriodLabel(weekEnding) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(weekEnding ?? ''));
  if (!match) return '';
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const prev = new Date(Date.UTC(y, m - 1, d) - 7 * DAY_MS);
  return `Woche vom ${germanDate(
    prev.getUTCFullYear(),
    prev.getUTCMonth() + 1,
    prev.getUTCDate()
  )} bis ${germanDate(y, m, d)}`;
}

/** Newest report first (weekEnding is YYYY-MM-DD, so it sorts as text). */
export function sortReports(reports) {
  return [...(reports ?? [])].sort((a, b) =>
    String(b.weekEnding ?? b.id ?? '').localeCompare(String(a.weekEnding ?? a.id ?? ''))
  );
}

/** Items per group in the fixed group order; unknown groups and empty groups are left out. */
export function groupItems(items) {
  const list = Array.isArray(items) ? items : [];
  return RELEASE_NOTE_GROUPS.map((group) => ({
    group,
    items: list.filter((item) => item && item.group === group && typeof item.title === 'string'),
  })).filter((entry) => entry.items.length > 0);
}

/** Failed addresses of the newest report's mail, for the hint on top. */
export function latestMailFailures(sortedReports) {
  const latest = sortedReports?.[0];
  const failed = latest?.mail?.failed;
  if (!Array.isArray(failed) || failed.length === 0) return null;
  return {
    period: reportPeriodLabel(latest.weekEnding),
    backfilled: Boolean(latest.backfilled),
    emails: failed.map((f) => (typeof f === 'string' ? f : f?.email)).filter(Boolean),
  };
}

/** Only real Trello card links are shown as links. */
export function safeTrelloUrl(value) {
  if (typeof value !== 'string') return null;
  return /^https:\/\/trello\.com\/c\/[A-Za-z0-9]+/.test(value) ? value : null;
}
