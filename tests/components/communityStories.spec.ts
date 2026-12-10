import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAX_STORY_TEXT_LENGTH,
  STORY_ANSWERS,
  STORY_INVITE_PAUSE_MS,
  STORY_ROLES,
  buildStoryDoc,
  canShareFile,
  firstNameFromDisplayName,
  isAllowedStoryPhotoUrl,
  nextStoryLimit,
  readStoryInviteDismissedAt,
  rememberStoryInviteDismissed,
  shouldShowStoryInvite,
  storyAnswerLabel,
  storyBrandName,
  storyQuestion,
  storyTextQuestion,
  validateStory,
} from '../../src/utils/communityStories';
import { storyAdminQuerySpec } from '../../src/hooks/useCommunityStories';
import { STORY_ANSWERS as SERVER_ANSWERS } from '../../functions/src/communityStoryLogic';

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
