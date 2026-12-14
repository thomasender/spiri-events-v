/**
 * "Tribe verbindet." sharing card (Trello 6b1933de): pure part. Which text goes on the
 * card, which photo may be loaded, where the card is stored. No I/O, so the Vitest specs
 * in tests/lib/ cover it without Firebase, sharp or satori. Rendering: renderTribeCard in
 * ./instagram/instagramImage.ts; callable + delete trigger: ./communityStory.ts.
 *
 * KEEP IN SYNC with src/utils/communityStories.js (answer keys and texts; guarded by
 * tests/lib/communityStoryCard.spec.ts).
 */

import { siteDomainForRegion } from './instagram/instagramContent';
import { resolveRegionId } from './regions';

export const STORY_ANSWERS: Readonly<
  Record<string, ReadonlyArray<{ key: string; label: string }>>
> = {
  organizer: [
    { key: 'bookings', label: 'Ich habe Buchungen erhalten.' },
    { key: 'visibility', label: 'Ich habe mehr Sichtbarkeit gewonnen.' },
    { key: 'newParticipants', label: 'Ich habe neue Teilnehmer erreicht.' },
    { key: 'cooperations', label: 'Ich habe neue Kooperationen gefunden.' },
    { key: 'network', label: 'Ich habe mein Netzwerk erweitert.' },
    { key: 'filledEvent', label: 'Ich konnte meine Veranstaltung füllen.' },
  ],
  participant: [
    { key: 'metPeople', label: 'Ich habe neue Menschen kennengelernt.' },
    { key: 'likeMinded', label: 'Ich habe Gleichgesinnte gefunden.' },
    { key: 'community', label: 'Ich habe Gemeinschaft erlebt.' },
    { key: 'inspiringEvents', label: 'Ich habe inspirierende Veranstaltungen entdeckt.' },
    { key: 'newMethods', label: 'Ich habe neue Techniken und Methoden kennengelernt.' },
    { key: 'newImpulses', label: 'Ich habe neue Impulse bekommen.' },
  ],
};

export const CARD_TITLE = 'Tribe verbindet.';
export const CARD_BRAND_NAME = 'Dein Tribe';
/** Longest quote on the card; longer texts are cut at a word boundary with "…". */
export const CARD_QUOTE_MAX = 280;
/** At most this many answers fit on the card. */
export const CARD_MAX_ANSWERS = 4;

/** Role labels without gendering; the feminine form only when `gender` is "female". */
const ROLE_LABELS: Record<string, string> = {
  organizer: 'Veranstalter',
  participant: 'Teilnehmer',
};
const ROLE_LABELS_FEMALE: Record<string, string> = {
  organizer: 'Veranstalterin',
  participant: 'Teilnehmerin',
};

/** Short headline words (max 2-3 words) per answer key; the card headline follows the bubbles. */
const ANSWER_HEADLINES: Readonly<Record<string, string>> = {
  bookings: 'Buchungen',
  visibility: 'Sichtbarkeit',
  newParticipants: 'Neue Gäste',
  cooperations: 'Kooperationen',
  network: 'Netzwerk',
  filledEvent: 'Volles Haus',
  metPeople: 'Begegnung',
  likeMinded: 'Gleichgesinnte',
  community: 'Gemeinschaft',
  inspiringEvents: 'Inspiration',
  newMethods: 'Neue Methoden',
  newImpulses: 'Neue Impulse',
};

/** Personal texts shorter than this get the chosen statements as a flowing sentence too. */
export const CARD_SHORT_TEXT_MAX = 150;

export interface StoryDoc {
  uid?: unknown;
  role?: unknown;
  answers?: unknown;
  text?: unknown;
  displayMode?: unknown;
  firstName?: unknown;
  photoURL?: unknown;
  regionId?: unknown;
  cardPath?: unknown;
  gender?: unknown;
  status?: unknown;
  consentPlatform?: unknown;
  reviewedAt?: unknown;
  createdAt?: unknown;
}

export interface TribeCardModel {
  title: string;
  /** Vorname, or null for "anonym" (then the logo stands where the photo would be). */
  name: string | null;
  roleLabel: string;
  /** The (shortened) personal text, or null when only answers were chosen. */
  quote: string | null;
  /** Answer texts shown when there is no quote. */
  answers: string[];
  /** The chosen statements as one sentence, only with a short (or no) personal text. */
  summary: string | null;
  /** "Dein Tribe" or, with two or more active regions, "Dein Tribe <Region>". */
  brand: string;
  siteDomain: string;
  /** Photo URL to load, only for "mit Vorname" and only from an allowed host. */
  photoURL: string | null;
}

/** Shortens at a word boundary and adds "…" (no cut inside a word). */
export function truncateForCard(text: string, max: number = CARD_QUOTE_MAX): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s,.;:!?–-]+$/, '')}…`;
}

/** "Ich habe A erhalten, B gewonnen und C erreicht." from the statements; null for none. */
export function joinAnswersToSentence(labels: string[]): string | null {
  if (labels.length === 0) return null;
  const parts = labels.map((l) => l.replace(/\.$/, ''));
  const HABE = 'Ich habe ';
  const joined = parts.map((part, i) => {
    if (i === 0) return part;
    // "Ich habe" is said once; a different verb (Ich konnte ...) starts a new clause.
    if (part.startsWith(HABE) && parts[i - 1].startsWith(HABE)) return part.slice(HABE.length);
    return `ich${part.slice(3)}`;
  });
  const text =
    joined.length === 1 ? joined[0] : `${joined.slice(0, -1).join(', ')} und ${joined.at(-1)}`;
  return `${text}.`;
}

/** Headline of the card: oriented on the chosen bubbles, 2-3 words; default "Tribe verbindet." */
export function cardHeadline(role: unknown, answers: unknown): string {
  const catalogue = typeof role === 'string' ? STORY_ANSWERS[role] : undefined;
  if (!catalogue || !Array.isArray(answers)) return CARD_TITLE;
  const words = catalogue
    .filter((a) => answers.includes(a.key))
    .map((a) => ANSWER_HEADLINES[a.key])
    .filter(Boolean);
  if (words.length === 0) return CARD_TITLE;
  const two = words.length > 1 ? `${words[0]} & ${words[1]}` : null;
  // "Sichtbarkeit & Buchungen" is three tokens; two-word headlines stay alone.
  return `${two && words[0].split(' ').length + words[1].split(' ').length <= 2 ? two : words[0]}.`;
}

/** Hosts the card renderer loads a profile photo from (no other URL is ever fetched). */
export function isAllowedCardPhotoUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 1000) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  return (
    host === 'firebasestorage.googleapis.com' || /^[a-z0-9-]+\.googleusercontent\.com$/.test(host)
  );
}

export function answerLabels(role: unknown, answers: unknown): string[] {
  const catalogue = typeof role === 'string' ? STORY_ANSWERS[role] : undefined;
  if (!catalogue || !Array.isArray(answers)) return [];
  return catalogue.filter((a) => answers.includes(a.key)).map((a) => a.label);
}

/**
 * What the card shows for a story. `regionName` is passed only when two or more regions
 * are active (dark launch); otherwise the card says just "Dein Tribe".
 */
export function buildTribeCardModel(
  story: StoryDoc,
  opts: { regionName?: string | null } = {}
): TribeCardModel {
  const withName = story.displayMode === 'firstName';
  const name =
    withName && typeof story.firstName === 'string' && story.firstName.trim()
      ? story.firstName.trim().slice(0, 40)
      : null;
  const text = typeof story.text === 'string' ? story.text.trim() : '';
  const labels = answerLabels(story.role, story.answers);
  return {
    title: cardHeadline(story.role, story.answers),
    name,
    roleLabel:
      (story.gender === 'female' ? ROLE_LABELS_FEMALE : ROLE_LABELS)[String(story.role)] ??
      ROLE_LABELS.participant,
    quote: text ? truncateForCard(text) : null,
    answers: text ? [] : labels.slice(0, CARD_MAX_ANSWERS),
    summary:
      text.length < CARD_SHORT_TEXT_MAX && text
        ? joinAnswersToSentence(labels.slice(0, CARD_MAX_ANSWERS))
        : null,
    brand: opts.regionName ? `${CARD_BRAND_NAME} ${opts.regionName}` : CARD_BRAND_NAME,
    // Same domain as the Instagram images (www.deintribe.at / .de / .ch by the region's
    // country; tests/lib/brandName.spec.ts keeps thetribe.at off the images).
    siteDomain: siteDomainForRegion(story.regionId),
    photoURL: name && isAllowedCardPhotoUrl(story.photoURL) ? story.photoURL : null,
  };
}

/**
 * Storage path of a story's card. Under users/{uid}/ so the existing storage.rules apply
 * (public read like the profile photo, only the owner deletes) and "Konto löschen", which
 * empties users/{uid}/, removes it too.
 */
export function cardStoragePath(uid: string, storyId: string): string {
  return `users/${uid}/tribe-card-${storyId}.jpg`;
}

const STORY_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** `{ storyId }` of the callable, or null when malformed. */
export function parseCardRequest(data: unknown): { storyId: string } | null {
  const storyId = (data as { storyId?: unknown } | null)?.storyId;
  return typeof storyId === 'string' && STORY_ID_PATTERN.test(storyId) ? { storyId } : null;
}

// ── Public copy for the ticker on the start page (Trello 6b1fe046) ───────────
// `community_stories` stays private. An approved report with platform consent is mirrored
// into `public_stories/{storyId}` (public read, written only here via the Admin SDK) with
// just what the ticker shows: no uid, no photo, no consent fields.

export const PUBLIC_STORIES_COLLECTION = 'public_stories';

export interface PublicStory {
  role: string;
  answers: string[];
  text: string;
  displayMode: 'anonymous' | 'firstName';
  /** Only with "mit Vorname". */
  firstName?: string;
  regionId: string;
  /** reviewedAt (or createdAt) of the source; null = the trigger sets the server time. */
  approvedAt: unknown;
}

/** Approved by staff and the author agreed to the platform (consent not withdrawn). */
export function isPublishableStory(story: StoryDoc | null | undefined): boolean {
  return Boolean(story) && story!.status === 'approved' && story!.consentPlatform === true;
}

/** The public copy of a story, or null when it must not be public. */
export function buildPublicStory(story: StoryDoc | null | undefined): PublicStory | null {
  if (!story || !isPublishableStory(story)) return null;
  const role = typeof story.role === 'string' && STORY_ANSWERS[story.role] ? story.role : null;
  if (!role) return null;
  const answers = Array.isArray(story.answers) ? story.answers : [];
  const keys = STORY_ANSWERS[role].map((a) => a.key).filter((key) => answers.includes(key));
  const text = typeof story.text === 'string' ? story.text.trim() : '';
  if (!text && keys.length === 0) return null;
  const firstName =
    story.displayMode === 'firstName' && typeof story.firstName === 'string'
      ? story.firstName.trim().slice(0, 40)
      : '';
  const copy: PublicStory = {
    role,
    answers: keys,
    text,
    displayMode: firstName ? 'firstName' : 'anonymous',
    regionId: resolveRegionId(story),
    approvedAt: story.reviewedAt ?? story.createdAt ?? null,
  };
  if (firstName) copy.firstName = firstName;
  return copy;
}

/** What the trigger does with `public_stories/{id}` after a write to the source doc. */
export function publicStoryAction(
  after: StoryDoc | null | undefined
): { type: 'set'; data: PublicStory } | { type: 'delete' } {
  const data = buildPublicStory(after);
  return data ? { type: 'set', data } : { type: 'delete' };
}

/** A card path that really belongs to this story (only such paths are deleted). */
export function isOwnCardPath(path: unknown, uid: unknown, storyId: string): path is string {
  return typeof uid === 'string' && path === cardStoragePath(uid, storyId);
}
