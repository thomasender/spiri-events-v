import { describe, expect, it, vi } from 'vitest';
import sharp from '../../functions/node_modules/sharp';
import {
  CARD_QUOTE_MAX,
  buildTribeCardModel,
  cardStoragePath,
  isAllowedCardPhotoUrl,
  cardHeadline,
  isOwnCardPath,
  joinAnswersToSentence,
  parseCardRequest,
  truncateForCard,
} from '../../functions/src/communityStoryLogic';
import {
  createCommunityStoryCardHandler,
  fetchCardPhoto,
  type CardDeps,
} from '../../functions/src/communityStory';
import {
  TRIBE_CARD_SIZE,
  tribeCardAvatarSize,
  buildTribeCardLayout,
  renderTribeCard,
  type Node,
} from '../../functions/src/instagram/instagramImage';

const PHOTO = 'https://firebasestorage.googleapis.com/v0/b/b/o/users%2Fu1%2Fp.jpg?alt=media';

/** All text of a satori tree, in order. */
function texts(node: Node | string | null | undefined): string[] {
  if (node == null) return [];
  if (typeof node === 'string') return [node];
  const kids = node.props.children;
  if (Array.isArray(kids)) return kids.flatMap((k) => texts(k as Node));
  return texts(kids as Node | string | undefined);
}

function images(node: Node | string | null | undefined): string[] {
  if (node == null || typeof node === 'string') return [];
  const own = node.type === 'img' ? [String(node.props.src)] : [];
  const kids = node.props.children;
  const list = Array.isArray(kids) ? kids : kids ? [kids] : [];
  return [...own, ...list.flatMap((k) => images(k as Node))];
}

describe('card model', () => {
  const story = {
    uid: 'u1',
    role: 'organizer',
    answers: ['visibility', 'bookings'],
    text: '',
    displayMode: 'firstName',
    firstName: 'Maria',
    photoURL: PHOTO,
    regionId: 'tirol',
  };

  it('shows title, first name, photo and the answers when there is no text', () => {
    const model = buildTribeCardModel(story);
    expect(model.title).toBe('Buchungen & Sichtbarkeit.');
    expect(model.name).toBe('Maria');
    expect(model.photoURL).toBe(PHOTO);
    expect(model.quote).toBeNull();
    expect(model.answers).toEqual([
      'Ich habe Buchungen erhalten.',
      'Ich habe mehr Sichtbarkeit gewonnen.',
    ]);
    expect(model.brand).toBe('Dein Tribe');
  });

  it('prefers the personal text over the answers', () => {
    const model = buildTribeCardModel({ ...story, text: 'Drei neue Gäste!' });
    expect(model.quote).toBe('Drei neue Gäste!');
    expect(model.answers).toEqual([]);
  });

  it('"anonym": no name, no photo', () => {
    const model = buildTribeCardModel({ ...story, displayMode: 'anonymous' });
    expect(model.name).toBeNull();
    expect(model.photoURL).toBeNull();
  });

  it('names the region only when the caller passes it (two or more active)', () => {
    expect(buildTribeCardModel(story, { regionName: 'Tirol' }).brand).toBe('Dein Tribe Tirol');
    expect(buildTribeCardModel(story, { regionName: null }).brand).toBe('Dein Tribe');
  });

  it('uses the Instagram domain of the region country', () => {
    expect(buildTribeCardModel(story).siteDomain).toBe('www.deintribe.at');
    expect(buildTribeCardModel({ ...story, regionId: 'berlin' }).siteDomain).toBe(
      'www.deintribe.de'
    );
  });

  it('never loads a photo from another host', () => {
    expect(buildTribeCardModel({ ...story, photoURL: 'https://evil.example/x.jpg' }).photoURL).toBe(
      null
    );
    expect(isAllowedCardPhotoUrl('https://lh3.googleusercontent.com/a/x')).toBe(true);
    expect(isAllowedCardPhotoUrl('http://lh3.googleusercontent.com/a/x')).toBe(false);
    expect(isAllowedCardPhotoUrl('https://firebasestorage.googleapis.com:8443/x')).toBe(false);
    expect(isAllowedCardPhotoUrl('https://x.googleusercontent.com.evil.example/a')).toBe(false);
  });

  it('shortens long texts at a word boundary', () => {
    const long = 'Wort '.repeat(100);
    const cut = truncateForCard(long);
    expect(cut.length).toBeLessThanOrEqual(CARD_QUOTE_MAX);
    expect(cut.endsWith('Wort…')).toBe(true);
    expect(truncateForCard('kurz')).toBe('kurz');
  });

  it('stores the card under the owner and checks paths before deleting', () => {
    expect(cardStoragePath('u1', 's1')).toBe('users/u1/tribe-card-s1.jpg');
    expect(isOwnCardPath('users/u1/tribe-card-s1.jpg', 'u1', 's1')).toBe(true);
    expect(isOwnCardPath('users/u2/tribe-card-s1.jpg', 'u1', 's1')).toBe(false);
    expect(parseCardRequest({ storyId: 'abc_D-1' })).toEqual({ storyId: 'abc_D-1' });
    expect(parseCardRequest({ storyId: '../x' })).toBeNull();
    expect(parseCardRequest(null)).toBeNull();
  });
});

describe('card content (feedback)', () => {
  const story = { role: 'organizer', displayMode: 'anonymous', regionId: 'tirol' };

  it('headline follows the bubbles, short, default otherwise', () => {
    expect(cardHeadline('organizer', ['visibility'])).toBe('Sichtbarkeit.');
    expect(cardHeadline('organizer', ['visibility', 'bookings'])).toBe('Buchungen & Sichtbarkeit.');
    expect(cardHeadline('organizer', ['newParticipants', 'network'])).toBe('Neue Gäste.');
    expect(cardHeadline('organizer', [])).toBe('Tribe verbindet.');
    expect(buildTribeCardModel({ ...story, answers: ['network'] }).title).toBe('Netzwerk.');
  });

  it('role without gendering, feminine only for known female gender', () => {
    expect(buildTribeCardModel({ ...story, answers: [] }).roleLabel).toBe('Veranstalter');
    expect(buildTribeCardModel({ ...story, answers: [], gender: 'female' }).roleLabel).toBe(
      'Veranstalterin'
    );
    expect(buildTribeCardModel({ ...story, role: 'participant' }).roleLabel).toBe('Teilnehmer');
  });

  it('a short text gets the statements as a flowing sentence', () => {
    const answers = ['bookings', 'visibility', 'newParticipants'];
    expect(buildTribeCardModel({ ...story, answers, text: 'Toll!' }).summary).toBe(
      'Ich habe Buchungen erhalten, mehr Sichtbarkeit gewonnen und neue Teilnehmer erreicht.'
    );
    expect(buildTribeCardModel({ ...story, answers, text: 'x '.repeat(100) }).summary).toBeNull();
    expect(buildTribeCardModel({ ...story, answers, text: '' }).summary).toBeNull();
    expect(
      joinAnswersToSentence([
        'Ich habe Buchungen erhalten.',
        'Ich konnte meine Veranstaltung füllen.',
      ])
    ).toBe('Ich habe Buchungen erhalten und ich konnte meine Veranstaltung füllen.');
  });

  it('photo is larger the less text there is', () => {
    const none = { quote: null, answers: [], summary: null };
    expect(tribeCardAvatarSize({ ...none, quote: 'Kurz.' })).toBeGreaterThan(
      tribeCardAvatarSize({ ...none, quote: 'x'.repeat(250) })
    );
  });
});

describe('card layout', () => {
  const base = {
    title: 'Tribe verbindet.',
    roleLabel: 'Teilnehmer',
    quote: null,
    answers: ['Ich habe Gemeinschaft erlebt.'],
    brand: 'Dein Tribe',
    siteDomain: 'www.deintribe.at',
  };

  it('with first name: name and photo', () => {
    const tree = buildTribeCardLayout({ ...base, name: 'Maria' }, 'data:image/jpeg;base64,AAA');
    expect(texts(tree)).toEqual(
      expect.arrayContaining([
        'Tribe verbindet.',
        'Maria',
        'Teilnehmer',
        'Ich habe Gemeinschaft erlebt.',
        'Dein Tribe',
        'www.deintribe.at',
      ])
    );
    expect(images(tree)).toContain('data:image/jpeg;base64,AAA');
  });

  it('anonymous: no name, the logo instead of a photo', () => {
    const tree = buildTribeCardLayout({ ...base, name: null }, null);
    expect(texts(tree)).toContain('Teilnehmer aus der Community');
    expect(texts(tree)).not.toContain('Maria');
    expect(images(tree).every((src) => src.startsWith('data:image/svg+xml'))).toBe(true);
  });

  it('renders a 4:5 JPEG, also when the photo is unreadable', async () => {
    const jpeg = await renderTribeCard(
      { ...base, name: 'Maria', quote: 'Schön.' },
      Buffer.from('kein Bild')
    );
    const meta = await sharp(jpeg).metadata();
    expect(meta.format).toBe('jpeg');
    expect([meta.width, meta.height]).toEqual([TRIBE_CARD_SIZE.width, TRIBE_CARD_SIZE.height]);
  });
});

describe('fetchCardPhoto', () => {
  const ok = (type = 'image/jpeg') =>
    ({
      ok: true,
      headers: new Headers({ 'content-type': type }),
      arrayBuffer: async () => new ArrayBuffer(4),
    }) as unknown as Response;

  it('loads only allowed hosts, without following redirects', async () => {
    const fetchImpl = vi.fn(async () => ok());
    expect(await fetchCardPhoto('https://evil.example/x.jpg', fetchImpl as never)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await fetchCardPhoto(PHOTO, fetchImpl as never)).toHaveLength(4);
    expect(fetchImpl).toHaveBeenCalledWith(PHOTO, expect.objectContaining({ redirect: 'error' }));
  });

  it('falls back (null) for non-images, errors and timeouts', async () => {
    expect(await fetchCardPhoto(PHOTO, (async () => ok('text/html')) as never)).toBeNull();
    expect(
      await fetchCardPhoto(PHOTO, (async () => {
        throw new Error('net');
      }) as never)
    ).toBeNull();
    const hanging = (_url: string, init: RequestInit) =>
      new Promise<Response>((_, reject) =>
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      );
    expect(await fetchCardPhoto(PHOTO, hanging as never, 10)).toBeNull();
  });
});

describe('createCommunityStoryCard handler', () => {
  function deps(overrides: Partial<CardDeps> = {}) {
    const saved: Record<string, Buffer> = {};
    const d: CardDeps & { saved: typeof saved; cardPaths: string[] } = {
      saved,
      cardPaths: [],
      readStory: async () => ({
        uid: 'u1',
        role: 'participant',
        answers: ['community'],
        text: '',
        displayMode: 'anonymous',
        regionId: 'tirol',
      }),
      activeRegionCount: async () => 1,
      fetchPhoto: vi.fn(async () => null),
      render: vi.fn(async () => Buffer.from('jpeg')),
      bucketName: 'bucket',
      file: (path) => ({
        save: async (data: Buffer) => {
          saved[path] = data;
        },
      }),
      setCardPath: async (_id, path) => {
        d.cardPaths.push(path);
      },
      token: () => 'tok',
      enforceRateLimit: () => {},
      ...overrides,
    };
    return d;
  }

  it('needs a login and a valid id', async () => {
    await expect(
      createCommunityStoryCardHandler({ data: { storyId: 's1' } }, deps())
    ).rejects.toThrow(/signed in/);
    await expect(
      createCommunityStoryCardHandler({ auth: { uid: 'u1' }, data: {} }, deps())
    ).rejects.toThrow(/storyId/);
  });

  it("refuses someone else's story", async () => {
    await expect(
      createCommunityStoryCardHandler({ auth: { uid: 'u2' }, data: { storyId: 's1' } }, deps())
    ).rejects.toThrow(/not found/);
  });

  it('stores the card under the owner and returns url and bytes', async () => {
    const d = deps();
    const res = await createCommunityStoryCardHandler(
      { auth: { uid: 'u1' }, data: { storyId: 's1' } },
      d
    );
    expect(res.cardPath).toBe('users/u1/tribe-card-s1.jpg');
    expect(res.url).toBe(
      'https://firebasestorage.googleapis.com/v0/b/bucket/o/users%2Fu1%2Ftribe-card-s1.jpg?alt=media&token=tok'
    );
    expect(Buffer.from(res.image, 'base64').toString()).toBe('jpeg');
    expect(d.cardPaths).toEqual(['users/u1/tribe-card-s1.jpg']);
    // anonymous: no photo is fetched; one active region: no region name
    expect(d.fetchPhoto).not.toHaveBeenCalled();
    expect(d.render).toHaveBeenCalledWith(expect.objectContaining({ brand: 'Dein Tribe' }), null);
  });

  it('adds the region with two active regions and loads the photo for "mit Vorname"', async () => {
    const d = deps({
      activeRegionCount: async () => 2,
      readStory: async () => ({
        uid: 'u1',
        role: 'organizer',
        answers: [],
        text: 'Hallo',
        displayMode: 'firstName',
        firstName: 'Maria',
        photoURL: PHOTO,
        regionId: 'tirol',
      }),
    });
    await createCommunityStoryCardHandler({ auth: { uid: 'u1' }, data: { storyId: 's1' } }, d);
    expect(d.fetchPhoto).toHaveBeenCalledWith(PHOTO);
    expect(d.render).toHaveBeenCalledWith(
      expect.objectContaining({ brand: 'Dein Tribe Tirol', name: 'Maria' }),
      null
    );
  });
});
