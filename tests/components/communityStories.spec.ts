import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAX_STORY_TEXT_LENGTH,
  STORY_ANSWERS,
  STORY_TICKER_CLOSED_KEY,
  TICKER_TEXT_MAX,
  STORY_INVITE_PAUSE_MS,
  STORY_ROLES,
  buildStoryDoc,
  canShareFile,
  firstNameFromDisplayName,
  isAllowedStoryPhotoUrl,
  nextStoryLimit,
  pickTickerStories,
  readStoryInviteDismissedAt,
  readStoryTickerClosed,
  rememberStoryInviteDismissed,
  rememberStoryTickerClosed,
  shouldShowStoryInvite,
  storyAnswerLabel,
  storyBrandName,
  storyQuestion,
  storyAnswersSentence,
  storyTextQuestion,
  tickerSentence,
  truncateStoryText,
  validateStory,
} from '../../src/utils/communityStories';
import { storyAdminQuerySpec } from '../../src/hooks/useCommunityStories';
import {
  STORY_ANSWERS as SERVER_ANSWERS,
  buildPublicStory,
  joinAnswersToSentence,
  publicStoryAction,
  truncateForCard,
} from '../../functions/src/communityStoryLogic';

const PHOTO = 'https://firebasestorage.googleapis.com/v0/b/x/o/users%2Fu1%2Fp.jpg?alt=media';

describe('answer catalogue', () => {
  it('has six answers per role with unique keys and the ticket texts', () => {
    for (const role of STORY_ROLES) {
      const keys = STORY_ANSWERS[role].map((a) => a.key);
      expect(keys).toHaveLength(6);
      expect(new Set(keys).size).toBe(6);
    }
    expect(storyAnswerLabel('organizer', 'bookings')).toBe('Ich habe Buchungen erhalten.');
    expect(storyAnswerLabel('participant', 'newImpulses')).toBe('Ich habe neue Impulse bekommen.');
    expect(storyAnswerLabel('participant', 'bookings')).toBeNull();
  });

  it('matches the server copy (card texts)', () => {
    expect(SERVER_ANSWERS).toEqual(
      Object.fromEntries(STORY_ROLES.map((r) => [r, STORY_ANSWERS[r].map((a) => ({ ...a }))]))
    );
  });

  it('matches the answer lists in firestore.rules', () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const fn = rules.slice(rules.indexOf('function isValidStoryAnswers'));
    for (const role of STORY_ROLES) {
      const m = new RegExp(`role == '${role}'[\\s\\S]*?hasOnly\\(\\[([^\\]]*)\\]`).exec(fn);
      const keys = [...(m?.[1] ?? '').matchAll(/'([^']+)'/g)].map((x) => x[1]);
      expect(keys).toEqual(STORY_ANSWERS[role].map((a) => a.key));
    }
  });
});

describe('titles (dark launch)', () => {
  it('shows no region name while fewer than two regions are active', () => {
    expect(storyBrandName('Vorarlberg', 1)).toBe('Dein Tribe');
    expect(storyBrandName('Vorarlberg', 0)).toBe('Dein Tribe');
    expect(storyBrandName('Tirol', 2)).toBe('Dein Tribe Tirol');
    expect(storyBrandName(null, 3)).toBe('Dein Tribe');
  });

  it('builds the questions of the ticket', () => {
    expect(storyQuestion('Dein Tribe')).toBe('Wie hast du von Dein Tribe profitiert?');
    expect(storyTextQuestion('Dein Tribe Tirol')).toBe(
      'Was soll die Welt über „Dein Tribe Tirol“ wissen?'
    );
  });
});

describe('validateStory', () => {
  const ok = {
    role: 'organizer',
    answers: ['bookings'],
    text: '',
    displayMode: 'anonymous',
    firstName: '',
  };

  it('accepts answers only, or text only', () => {
    expect(validateStory(ok)).toEqual({});
    expect(validateStory({ ...ok, answers: [], text: 'Schön war es.' })).toEqual({});
  });

  it('needs a role, an answer or text, and a first name with "mit Vorname"', () => {
    expect(validateStory({ ...ok, role: '' }).role).toBeTruthy();
    expect(validateStory({ ...ok, answers: [], text: '  ' }).answers).toBeTruthy();
    expect(
      validateStory({ ...ok, displayMode: 'firstName', firstName: ' ' }).firstName
    ).toBeTruthy();
    expect(validateStory({ ...ok, displayMode: 'x' }).displayMode).toBeTruthy();
  });

  it('rejects answers of the other role and too long texts', () => {
    expect(validateStory({ ...ok, answers: ['metPeople'] }).answers).toBeTruthy();
    expect(validateStory({ ...ok, text: 'a'.repeat(MAX_STORY_TEXT_LENGTH + 1) }).text).toBeTruthy();
  });
});

describe('buildStoryDoc', () => {
  const input = {
    uid: 'u1',
    role: 'participant',
    answers: ['newImpulses', 'metPeople', 'bookings'],
    text: '  Toll!  ',
    displayMode: 'firstName',
    firstName: ' Maria ',
    photoURL: PHOTO,
    regionId: 'tirol',
    consentPlatform: true,
    consentInstagram: false,
  };

  it('keeps catalogue order, drops foreign answers, trims, starts pending', () => {
    expect(buildStoryDoc(input)).toEqual({
      uid: 'u1',
      role: 'participant',
      answers: ['metPeople', 'newImpulses'],
      text: 'Toll!',
      displayMode: 'firstName',
      firstName: 'Maria',
      photoURL: PHOTO,
      regionId: 'tirol',
      consentPlatform: true,
      consentInstagram: false,
      status: 'pending',
    });
  });

  it('"anonym" stores neither name nor photo', () => {
    const doc = buildStoryDoc({ ...input, displayMode: 'anonymous' });
    expect(doc.firstName).toBeNull();
    expect(doc.photoURL).toBeNull();
  });

  it('drops photos from other hosts and falls back to Vorarlberg', () => {
    const doc = buildStoryDoc({ ...input, photoURL: 'https://evil.example/p.jpg', regionId: 'x' });
    expect(doc.photoURL).toBeNull();
    expect(doc.regionId).toBe('vorarlberg');
    expect(buildStoryDoc({ ...input, regionId: undefined }).regionId).toBe('vorarlberg');
  });

  it('accepts only the photo hosts of the rules', () => {
    expect(isAllowedStoryPhotoUrl(PHOTO)).toBe(true);
    expect(isAllowedStoryPhotoUrl('https://lh3.googleusercontent.com/a/x')).toBe(true);
    expect(isAllowedStoryPhotoUrl('data:image/png;base64,xx')).toBe(false);
    expect(isAllowedStoryPhotoUrl(null)).toBe(false);
  });
});

describe('small helpers', () => {
  it('takes the first word of the display name', () => {
    expect(firstNameFromDisplayName('  Maria Muster ')).toBe('Maria');
    expect(firstNameFromDisplayName(null)).toBe('');
  });

  it('counts the rate-limit marker per day', () => {
    const day = 20000;
    const now = day * 86400000 + 1000;
    expect(nextStoryLimit(null, now)).toEqual({ day, count: 1 });
    expect(nextStoryLimit({ day, count: 2 }, now)).toEqual({ day, count: 3 });
    expect(nextStoryLimit({ day: day - 1, count: 4 }, now)).toEqual({ day, count: 1 });
  });

  it('offers sharing only when the browser can share files', () => {
    const file = {} as File;
    expect(canShareFile(undefined, file)).toBe(false);
    expect(canShareFile({ share: () => {} }, file)).toBe(false);
    expect(canShareFile({ share: () => {}, canShare: () => false }, file)).toBe(false);
    expect(canShareFile({ share: () => {}, canShare: () => true }, file)).toBe(true);
    expect(
      canShareFile(
        {
          share: () => {},
          canShare: () => {
            throw new Error('x');
          },
        },
        file
      )
    ).toBe(false);
  });
});

describe('invitation bubble', () => {
  const now = 1_800_000_000_000;

  it('is for signed-in members only', () => {
    expect(shouldShowStoryInvite({ signedIn: false, dismissedAt: 0, now })).toBe(false);
    expect(shouldShowStoryInvite({ signedIn: true, dismissedAt: 0, now })).toBe(true);
  });

  it('comes back at most once a month after closing', () => {
    expect(shouldShowStoryInvite({ signedIn: true, dismissedAt: now - 1000, now })).toBe(false);
    expect(
      shouldShowStoryInvite({ signedIn: true, dismissedAt: now - STORY_INVITE_PAUSE_MS, now })
    ).toBe(true);
  });

  it('remembers the close in storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(readStoryInviteDismissedAt(storage)).toBe(0);
    rememberStoryInviteDismissed(now, storage);
    expect(readStoryInviteDismissedAt(storage)).toBe(now);
  });
});

describe('admin query', () => {
  it('reads everything for Super-Admins and only her regions for a moderator', () => {
    expect(storyAdminQuerySpec({ isSuperAdmin: true })).toEqual({
      orderByCreated: true,
      regionIds: null,
    });
    expect(
      storyAdminQuerySpec({ isRegionModerator: true, moderatorRegionIds: ['tirol', 'nope'] })
    ).toEqual({ orderByCreated: false, regionIds: ['tirol'] });
    expect(storyAdminQuerySpec({})).toBeNull();
  });
});

describe('ticker: pickTickerStories', () => {
  const mk = (id: string, regionId = 'vorarlberg') => ({ id, regionId });
  const noShuffle = () => 0.999999; // Fisher-Yates with j = i keeps the order

  it('shows the region first and fills up with other regions below three', () => {
    const picked = pickTickerStories(
      [mk('a')],
      [mk('x', 'tirol'), mk('y', 'tirol'), mk('z', 'tirol')],
      {
        random: noShuffle,
      }
    );
    expect(picked.map((s) => s.id)).toEqual(['a', 'x', 'y']);
  });

  it('does not borrow when the region has enough, and caps the line', () => {
    const own = Array.from({ length: 20 }, (_, i) => mk(`r${i}`));
    const picked = pickTickerStories(own, [mk('x', 'tirol')], { random: noShuffle });
    expect(picked).toHaveLength(12);
    expect(picked.every((s) => s.regionId === 'vorarlberg')).toBe(true);
  });

  it('shuffles, never repeats a report and copes with nothing', () => {
    const own = [mk('a'), mk('b'), mk('c')];
    const picked = pickTickerStories(own, [], { random: () => 0 });
    expect(picked.map((s) => s.id).sort()).toEqual(['a', 'b', 'c']);
    expect(picked.map((s) => s.id)).not.toEqual(['a', 'b', 'c']);
    expect(
      pickTickerStories([mk('a')], [mk('a'), mk('b', 'tirol')], { random: noShuffle })
    ).toEqual([mk('a'), mk('b', 'tirol')]);
    expect(pickTickerStories([], [])).toEqual([]);
    expect(pickTickerStories(undefined, undefined)).toEqual([]);
  });
});

describe('ticker: tickerSentence', () => {
  const base = {
    role: 'participant',
    answers: ['metPeople'],
    text: 'Ich habe hier meine Tanzgruppe gefunden.',
    displayMode: 'anonymous',
    regionId: 'vorarlberg',
  };

  it('"anonym" names nobody and speaks gender-neutrally', () => {
    expect(tickerSentence(base)).toBe(
      'Eine teilnehmende Person: „Ich habe hier meine Tanzgruppe gefunden.“'
    );
    expect(tickerSentence({ ...base, role: 'organizer', firstName: 'Julia' })).toBe(
      'Eine veranstaltende Person: „Ich habe hier meine Tanzgruppe gefunden.“'
    );
  });

  it('"mit Vorname" starts with the first name', () => {
    expect(tickerSentence({ ...base, displayMode: 'firstName', firstName: ' Julia ' })).toBe(
      'Julia: „Ich habe hier meine Tanzgruppe gefunden.“'
    );
  });

  it('uses the answers as a sentence when there is no text', () => {
    expect(tickerSentence({ ...base, text: '', answers: ['metPeople', 'community'] })).toBe(
      'Eine teilnehmende Person: „Ich habe neue Menschen kennengelernt und Gemeinschaft erlebt.“'
    );
    expect(tickerSentence({ ...base, text: '', answers: [] })).toBeNull();
    expect(tickerSentence(null)).toBeNull();
  });

  it('cuts long texts at a word boundary', () => {
    const long = 'Wort '.repeat(80);
    const sentence = tickerSentence({ ...base, text: long })!;
    const quote = sentence.slice(sentence.indexOf('„') + 1, -1);
    expect(quote.length).toBeLessThanOrEqual(TICKER_TEXT_MAX);
    expect(quote.endsWith('Wort…')).toBe(true);
  });

  it('adds a region name only when the caller passes one (dark launch)', () => {
    expect(tickerSentence(base, { regionName: null })).not.toContain('Vorarlberg');
    expect(tickerSentence(base, { regionName: 'Tirol' })).toBe(
      'Eine teilnehmende Person (Tirol): „Ich habe hier meine Tanzgruppe gefunden.“'
    );
  });

  it('shortens and joins like the server copy of the card', () => {
    const text = 'Ein sehr langer Satz, '.repeat(20);
    expect(truncateStoryText(text, 280)).toBe(truncateForCard(text, 280));
    for (const answers of [['bookings'], ['bookings', 'visibility', 'filledEvent'], []]) {
      const labels = STORY_ANSWERS.organizer
        .filter((a) => answers.includes(a.key))
        .map((a) => a.label);
      expect(storyAnswersSentence('organizer', answers)).toBe(joinAnswersToSentence(labels));
    }
  });

  it('remembers the close for this visit only', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(readStoryTickerClosed(storage)).toBe(false);
    rememberStoryTickerClosed(storage);
    expect(store.get(STORY_TICKER_CLOSED_KEY)).toBe('1');
    expect(readStoryTickerClosed(storage)).toBe(true);
  });
});

describe('public copy of a report (public_stories)', () => {
  const source = {
    uid: 'u1',
    role: 'participant',
    answers: ['newImpulses', 'metPeople', 'bookings'],
    text: ' Toll! ',
    displayMode: 'firstName',
    firstName: 'Julia',
    photoURL: PHOTO,
    regionId: 'tirol',
    consentPlatform: true,
    consentInstagram: true,
    status: 'approved',
    cardPath: 'users/u1/tribe-card-s1.jpg',
    reviewedBy: 'boss',
    reviewedAt: 'REVIEWED',
    createdAt: 'CREATED',
  };

  it('carries only the ticker fields: no uid, no photo, no consents', () => {
    const copy = buildPublicStory(source);
    expect(copy).toEqual({
      role: 'participant',
      answers: ['metPeople', 'newImpulses'],
      text: 'Toll!',
      displayMode: 'firstName',
      firstName: 'Julia',
      regionId: 'tirol',
      approvedAt: 'REVIEWED',
    });
    for (const key of [
      'uid',
      'photoURL',
      'consentPlatform',
      'consentInstagram',
      'cardPath',
      'reviewedBy',
    ]) {
      expect(copy).not.toHaveProperty(key);
    }
  });

  it('"anonym" has no first name, a missing region means Vorarlberg', () => {
    const copy = buildPublicStory({
      ...source,
      displayMode: 'anonymous',
      firstName: 'Julia',
      regionId: undefined,
      reviewedAt: undefined,
    });
    expect(copy).not.toHaveProperty('firstName');
    expect(copy?.displayMode).toBe('anonymous');
    expect(copy?.regionId).toBe('vorarlberg');
    expect(copy?.approvedAt).toBe('CREATED');
  });

  it('exists only for approved reports with platform consent', () => {
    expect(buildPublicStory({ ...source, status: 'pending' })).toBeNull();
    expect(buildPublicStory({ ...source, status: 'rejected' })).toBeNull();
    expect(buildPublicStory({ ...source, consentPlatform: false })).toBeNull();
    expect(buildPublicStory({ ...source, consentPlatform: undefined })).toBeNull();
    expect(buildPublicStory({ ...source, role: 'admin' })).toBeNull();
    expect(buildPublicStory({ ...source, text: '', answers: [] })).toBeNull();
  });

  it('the trigger writes on approval and deletes on rejection, withdrawal or deletion', () => {
    expect(publicStoryAction(source).type).toBe('set');
    expect(publicStoryAction({ ...source, status: 'rejected' })).toEqual({ type: 'delete' });
    expect(publicStoryAction({ ...source, consentPlatform: false })).toEqual({ type: 'delete' });
    expect(publicStoryAction(null)).toEqual({ type: 'delete' });
    expect(publicStoryAction(undefined)).toEqual({ type: 'delete' });
  });
});
