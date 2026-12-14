// "Tribe verbindet." (Trello 6b1933de): members share their experience with the platform.
// Pure rules, no Firebase, no window access at import time. Stored in
// `community_stories/{id}` (firestore.rules), the sharing card is rendered by the callable
// createCommunityStoryCard (functions/src/communityStory.ts). Nothing is published
// automatically: a Super-Admin (or the Regions-Moderator:in of the region) approves first.
//
// KEEP IN SYNC with functions/src/communityStoryLogic.ts and the answer lists in
// firestore.rules (guarded by tests/components/communityStories.spec.ts).

import { BRAND_NAME } from '../config/brand.js';
import { DEFAULT_REGION_ID, isRegionSlug } from './regions.js';

export const STORY_ROLES = ['organizer', 'participant'];

export const STORY_ROLE_LABELS = Object.freeze({
  organizer: 'Veranstalter',
  participant: 'Teilnehmer',
});

// Fixed keys, texts only here (and in the server copy for the card). A text may be
// reworded later; the key stays, so stored stories keep their meaning.
export const STORY_ANSWERS = Object.freeze({
  organizer: Object.freeze([
    { key: 'bookings', label: 'Ich habe Buchungen erhalten.' },
    { key: 'visibility', label: 'Ich habe mehr Sichtbarkeit gewonnen.' },
    { key: 'newParticipants', label: 'Ich habe neue Teilnehmer erreicht.' },
    { key: 'cooperations', label: 'Ich habe neue Kooperationen gefunden.' },
    { key: 'network', label: 'Ich habe mein Netzwerk erweitert.' },
    { key: 'filledEvent', label: 'Ich konnte meine Veranstaltung füllen.' },
  ]),
  participant: Object.freeze([
    { key: 'metPeople', label: 'Ich habe neue Menschen kennengelernt.' },
    { key: 'likeMinded', label: 'Ich habe Gleichgesinnte gefunden.' },
    { key: 'community', label: 'Ich habe Gemeinschaft erlebt.' },
    { key: 'inspiringEvents', label: 'Ich habe inspirierende Veranstaltungen entdeckt.' },
    { key: 'newMethods', label: 'Ich habe neue Techniken und Methoden kennengelernt.' },
    { key: 'newImpulses', label: 'Ich habe neue Impulse bekommen.' },
  ]),
});

export const STORY_DISPLAY_MODES = ['anonymous', 'firstName'];
export const STORY_STATUSES = ['pending', 'approved', 'rejected'];
export const STORY_STATUS_LABELS = Object.freeze({
  pending: 'Wartet auf Freigabe',
  approved: 'Freigegeben',
  rejected: 'Abgelehnt',
});

export const MAX_STORY_TEXT_LENGTH = 500;
export const MAX_STORY_FIRST_NAME_LENGTH = 40;

export const STORY_INVITE_TEXT = 'Du kannst jetzt deine Erfahrung mit der Welt teilen';
export const STORY_TEXT_PLACEHOLDER =
  'Hier ist Platz für deine Erfahrungen, besonderen Begegnungen und persönlichen Erfolgsgeschichten. Was würdest du einem Freund erzählen?';
export const STORY_SUBMIT_LABEL = 'Meine Erfahrung teilen';

/** Label of an answer key for a role, or null for an unknown key. */
export function storyAnswerLabel(role, key) {
  return STORY_ANSWERS[role]?.find((a) => a.key === key)?.label ?? null;
}

/**
 * "Dein Tribe" plus the region name, but only with two or more active regions (dark launch:
 * with only Vorarlberg active no region name may appear anywhere).
 */
export function storyBrandName(regionName, activeRegionCount) {
  return activeRegionCount >= 2 && regionName ? `${BRAND_NAME} ${regionName}` : BRAND_NAME;
}

/** „Wie hast du von Dein Tribe [Region] profitiert?“ */
export function storyQuestion(brand) {
  return `Wie hast du von ${brand} profitiert?`;
}

/** „Was soll die Welt über „Dein Tribe [Region]“ wissen?“ */
export function storyTextQuestion(brand) {
  return `Was soll die Welt über „${brand}“ wissen?`;
}

/** First word of the display name ("Maria Muster" -> "Maria"), trimmed to the limit. */
export function firstNameFromDisplayName(displayName) {
  const first = String(displayName ?? '')
    .trim()
    .split(/\s+/)[0];
  return (first || '').slice(0, MAX_STORY_FIRST_NAME_LENGTH);
}

/** Photo hosts the rules (and the card renderer) accept: Firebase Storage and Google avatars. */
const PHOTO_URL_PATTERN =
  /^(https:\/\/(firebasestorage\.googleapis\.com|[a-z0-9-]+\.googleusercontent\.com)|http:\/\/(127\.0\.0\.1|localhost):[0-9]+)\/.*/;

export function isAllowedStoryPhotoUrl(url) {
  return typeof url === 'string' && url.length <= 1000 && PHOTO_URL_PATTERN.test(url);
}

/** Field errors of the form (German, for the user); empty object = valid. */
export function validateStory({ role, answers, text, displayMode, firstName }) {
  const errors = {};
  if (!STORY_ROLES.includes(role)) {
    errors.role = 'Bitte wähle, ob du Veranstalter oder Teilnehmer bist.';
  }
  const list = Array.isArray(answers) ? answers : [];
  if (STORY_ROLES.includes(role) && list.some((key) => !storyAnswerLabel(role, key))) {
    errors.answers = 'Bitte wähle nur Antworten aus der Liste.';
  }
  const trimmed = String(text ?? '').trim();
  if (trimmed.length > MAX_STORY_TEXT_LENGTH) {
    errors.text = `Bitte maximal ${MAX_STORY_TEXT_LENGTH} Zeichen.`;
  }
  if (!errors.answers && list.length === 0 && !trimmed) {
    errors.answers = 'Wähle mindestens eine Antwort oder schreib ein paar Worte.';
  }
  if (!STORY_DISPLAY_MODES.includes(displayMode)) {
    errors.displayMode = 'Bitte wähle, ob du anonym oder mit Vornamen teilen möchtest.';
  } else if (displayMode === 'firstName') {
    const name = String(firstName ?? '').trim();
    if (!name) errors.firstName = 'Bitte gib deinen Vornamen an.';
    else if (name.length > MAX_STORY_FIRST_NAME_LENGTH) {
      errors.firstName = `Der Vorname darf höchstens ${MAX_STORY_FIRST_NAME_LENGTH} Zeichen lang sein.`;
    }
  }
  return errors;
}

/**
 * The fields of a new `community_stories` doc (without createdAt, which the caller sets with
 * serverTimestamp()). Answers keep the catalogue order; the photo is only stored with
 * "mit Vorname" and only from an allowed host; a missing region means Vorarlberg.
 */
export function buildStoryDoc({
  uid,
  role,
  answers,
  text,
  displayMode,
  firstName,
  photoURL,
  regionId,
  consentPlatform,
  consentInstagram,
}) {
  const chosen = new Set(Array.isArray(answers) ? answers : []);
  const withName = displayMode === 'firstName';
  return {
    uid,
    role,
    answers: (STORY_ANSWERS[role] ?? []).map((a) => a.key).filter((key) => chosen.has(key)),
    text: String(text ?? '')
      .trim()
      .slice(0, MAX_STORY_TEXT_LENGTH),
    displayMode: withName ? 'firstName' : 'anonymous',
    firstName: withName
      ? String(firstName ?? '')
          .trim()
          .slice(0, MAX_STORY_FIRST_NAME_LENGTH)
      : null,
    photoURL: withName && isAllowedStoryPhotoUrl(photoURL) ? photoURL : null,
    regionId: isRegionSlug(regionId) ? regionId : DEFAULT_REGION_ID,
    consentPlatform: consentPlatform === true,
    consentInstagram: consentInstagram === true,
    status: 'pending',
  };
}

/** Rate-limit marker `community_story_limits/{uid}` written in the same batch as the story. */
export function nextStoryLimit(prev, nowMs) {
  const day = Math.floor(nowMs / 86400000);
  const count = prev && prev.day === day ? (Number(prev.count) || 0) + 1 : 1;
  return { day, count };
}

// ── Invitation bubble at the feedback button ──────────────────────────────────
// Shown to signed-in members until they close it; after that at most once a month.

export const STORY_INVITE_DISMISSED_KEY = 'tribe:storyInviteDismissedAt';
export const STORY_INVITE_PAUSE_MS = 30 * 24 * 60 * 60 * 1000;

export function shouldShowStoryInvite({ signedIn, dismissedAt, now }) {
  if (!signedIn) return false;
  const last = Number(dismissedAt);
  if (!Number.isFinite(last) || last <= 0) return true;
  return now - last >= STORY_INVITE_PAUSE_MS;
}

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readStoryInviteDismissedAt(storage = defaultStorage()) {
  try {
    return Number(storage?.getItem(STORY_INVITE_DISMISSED_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function rememberStoryInviteDismissed(now = Date.now(), storage = defaultStorage()) {
  try {
    storage?.setItem(STORY_INVITE_DISMISSED_KEY, String(now));
  } catch {
    // Private mode / full storage: the bubble simply shows again next time.
  }
}

// ── Sharing the card ──────────────────────────────────────────────────────────

/** File name of the downloaded card. */
export const STORY_CARD_FILE_NAME = 'tribe-verbindet.jpg';

/** Link on every shared card; WhatsApp status / Instagram story need it as text. */
export const STORY_SHARE_URL = 'https://www.deintribe.at';
export const STORY_SHARE_TEXT = `Tribe verbindet. Mehr dazu auf ${STORY_SHARE_URL}`;

/** True when the browser can share this file through the system sheet (mostly phones). */
export function canShareFile(nav, file) {
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try {
    return nav.canShare({ files: [file] }) === true;
  } catch {
    return false;
  }
}

// ── Ticker on the start page (Trello 6b1fe046) ────────────────────────────────
// Reads the public copies `public_stories/{id}` (approved + platform consent, no uid,
// no photo; written by onCommunityStoryWrittenMirrorPublic in functions/src/communityStory.ts).

/** Below this many reports of the visitor's region the ticker borrows from other regions. */
export const TICKER_MIN_STORIES = 3;
/** At most this many sentences run through the ticker. */
export const TICKER_MAX_STORIES = 12;
/** Longest quote in the ticker; longer texts are cut at a word boundary with "…". */
export const TICKER_TEXT_MAX = 140;

/** Fisher-Yates on a copy; `random` is injectable for tests. */
function shuffled(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Which reports the ticker shows: the region's own first (shuffled), filled up with
 * shuffled reports of other regions while there are fewer than TICKER_MIN_STORIES.
 */
export function pickTickerStories(
  regionStories,
  otherStories = [],
  { random = Math.random, min = TICKER_MIN_STORIES, max = TICKER_MAX_STORIES } = {}
) {
  const own = shuffled(regionStories ?? [], random);
  const seen = new Set(own.map((s) => s.id));
  const fill =
    own.length < min
      ? shuffled(
          (otherStories ?? []).filter((s) => !seen.has(s.id)),
          random
        ).slice(0, min - own.length)
      : [];
  return [...own, ...fill].slice(0, max);
}

/** Shortens at a word boundary and adds "…" (KEEP IN SYNC with truncateForCard on the server). */
export function truncateStoryText(text, max = TICKER_TEXT_MAX) {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s,.;:!?–-]+$/, '')}…`;
}

/**
 * "Ich habe A erhalten, B gewonnen und C erreicht." (KEEP IN SYNC with joinAnswersToSentence
 * in functions/src/communityStoryLogic.ts); null for no answers.
 */
export function storyAnswersSentence(role, answers) {
  const chosen = Array.isArray(answers) ? answers : [];
  const parts = (STORY_ANSWERS[role] ?? [])
    .filter((a) => chosen.includes(a.key))
    .map((a) => a.label.replace(/\.$/, ''));
  if (parts.length === 0) return null;
  const HABE = 'Ich habe ';
  const joined = parts.map((part, i) => {
    if (i === 0) return part;
    if (part.startsWith(HABE) && parts[i - 1].startsWith(HABE)) return part.slice(HABE.length);
    return `ich${part.slice(3)}`;
  });
  const text =
    joined.length === 1 ? joined[0] : `${joined.slice(0, -1).join(', ')} und ${joined.at(-1)}`;
  return `${text}.`;
}

/** Who speaks in an "anonym" report: gender-neutral, by role. */
const TICKER_ANONYMOUS_SPEAKER = Object.freeze({
  organizer: 'Eine veranstaltende Person',
  participant: 'Eine teilnehmende Person',
});

/**
 * One ticker sentence. "anonym": „Eine teilnehmende Person: „…““ without any name;
 * "mit Vorname": „Julia: „…““. The text (or, without text, the chosen answers as one
 * sentence) is cut to about TICKER_TEXT_MAX characters. `regionName` is appended only when
 * the caller passes one (dark launch: only with two or more active regions). null = nothing
 * to show.
 */
export function tickerSentence(story, { regionName = null } = {}) {
  if (!story) return null;
  const text = String(story.text ?? '').trim();
  const body = text
    ? truncateStoryText(text)
    : truncateStoryText(storyAnswersSentence(story.role, story.answers) ?? '');
  if (!body) return null;
  const name =
    story.displayMode === 'firstName' && typeof story.firstName === 'string'
      ? story.firstName.trim().slice(0, MAX_STORY_FIRST_NAME_LENGTH)
      : '';
  const speaker =
    name || TICKER_ANONYMOUS_SPEAKER[story.role] || TICKER_ANONYMOUS_SPEAKER.participant;
  const region = regionName ? ` (${regionName})` : '';
  return `${speaker}${region}: „${body}“`;
}

// Closing the ticker hides it until the next visit (this browser tab session).
export const STORY_TICKER_CLOSED_KEY = 'tribe:storyTickerClosed';

function sessionStore() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function readStoryTickerClosed(storage = sessionStore()) {
  try {
    return storage?.getItem(STORY_TICKER_CLOSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberStoryTickerClosed(storage = sessionStore()) {
  try {
    storage?.setItem(STORY_TICKER_CLOSED_KEY, '1');
  } catch {
    // Private mode / full storage: it simply shows again after a reload.
  }
}
