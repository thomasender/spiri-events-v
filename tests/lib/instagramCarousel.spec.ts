import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getNextWeekWindow,
  isCarouselEligible,
  groupCarousels,
  buildCarouselCaption,
  buildCoverModel,
  formatWeekRange,
  carouselPostId,
  runWeeklyCarousels,
  previewWeeklyCarousels,
  summarizeCandidates,
  type CarouselDeps,
  type CarouselEvent,
  type CarouselPostRecord,
} from '../../functions/src/instagram/instagramCarousel';
import {
  CAROUSEL_BEZIRKE,
  INSTAGRAM_SCHEDULED_REGION_IDS,
  bezirkCoverPhrase,
  bezirkInPhrase,
  bezirkLabel,
  carouselBezirkeFor,
  runForRegions,
} from '../../functions/src/instagram/instagramRegionConfig';
import { buildCoverLayout } from '../../functions/src/instagram/instagramImage';
import {
  BIO_LINK_LINE,
  CAPTION_CTA,
  CAPTION_MAX_LENGTH,
} from '../../functions/src/instagram/instagramContent';

const TOKEN = 'SECRET_TOKEN_123';
// Sunday 2026-10-04 10:00 Vienna (CEST, UTC+2)
const SUNDAY = new Date('2026-10-04T08:00:00Z');
const WINDOW = { start: '2026-10-05', end: '2026-10-11' };

function ev(over: Partial<CarouselEvent> = {}): CarouselEvent {
  return {
    id: 'e1',
    status: 'approved',
    instagramConsent: true,
    title: 'Kakao Zeremonie',
    date: '2026-10-07',
    time: '18:00',
    place: 'Studio Eins',
    bezirk: 'Dornbirn',
    ...over,
  };
}

describe('getNextWeekWindow', () => {
  it('returns the Monday-Sunday after a Sunday', () => {
    expect(getNextWeekWindow(SUNDAY)).toEqual(WINDOW);
  });

  it('uses the Vienna date, not UTC (Sunday 00:30 Vienna is still Saturday UTC)', () => {
    expect(getNextWeekWindow(new Date('2026-10-03T22:30:00Z'))).toEqual(WINDOW);
  });

  it('works when the week contains the end of DST (Oct 25 2026)', () => {
    expect(getNextWeekWindow(new Date('2026-10-18T08:00:00Z'))).toEqual({
      start: '2026-10-19',
      end: '2026-10-25',
    });
    // The Sunday of the clock change itself, 10:00 Vienna (CET)
    expect(getNextWeekWindow(new Date('2026-10-25T09:00:00Z'))).toEqual({
      start: '2026-10-26',
      end: '2026-11-01',
    });
  });

  it('works across the start of DST (Mar 29 2026)', () => {
    expect(getNextWeekWindow(new Date('2026-03-22T09:00:00Z'))).toEqual({
      start: '2026-03-23',
      end: '2026-03-29',
    });
    expect(getNextWeekWindow(new Date('2026-03-29T08:00:00Z'))).toEqual({
      start: '2026-03-30',
      end: '2026-04-05',
    });
  });

  it('crosses the year end', () => {
    const w = getNextWeekWindow(new Date('2026-12-27T09:00:00Z'));
    expect(w).toEqual({ start: '2026-12-28', end: '2027-01-03' });
    expect(formatWeekRange(w)).toBe('28. Dez 2026 – 3. Jan 2027');
  });

  it('formats ranges within one month and across months', () => {
    expect(formatWeekRange(WINDOW)).toBe('5. – 11. Okt 2026');
    expect(formatWeekRange({ start: '2026-10-26', end: '2026-11-01' })).toBe(
      '26. Okt – 1. Nov 2026'
    );
  });
});

describe('isCarouselEligible', () => {
  it('accepts an approved, consented event in the window with a Bezirk', () => {
    expect(isCarouselEligible(ev(), WINDOW)).toBe(true);
    expect(isCarouselEligible(ev({ date: '2026-10-05' }), WINDOW)).toBe(true);
    expect(isCarouselEligible(ev({ date: '2026-10-11' }), WINDOW)).toBe(true);
  });

  it('rejects everything else', () => {
    expect(isCarouselEligible(ev({ status: 'pending' }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ instagramConsent: undefined }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ instagramConsent: false }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ instagramConsent: 'true' }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ curation: { organizerRef: 'o1' } } as never), WINDOW)).toBe(
      false
    );
    expect(isCarouselEligible(ev({ date: '2026-10-04' }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ date: '2026-10-12' }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ bezirk: '' }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ bezirk: undefined }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ bezirk: 'Grenznahe' }), WINDOW)).toBe(true);
    expect(isCarouselEligible(ev({ bezirk: 'Wien' }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ isOnline: true, bezirk: 'Dornbirn' }), WINDOW)).toBe(false);
    // cancelled: whole event, or this occurrence's date only
    expect(isCarouselEligible(ev({ cancelled: true }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ cancelledDates: ['2026-10-07'] }), WINDOW)).toBe(false);
    expect(isCarouselEligible(ev({ cancelledDates: ['2026-10-14'] }), WINDOW)).toBe(true);
  });
});

describe('groupCarousels', () => {
  it('groups per Bezirk, sorts by date/time and skips empty Bezirke', () => {
    const groups = groupCarousels(
      [
        ev({ id: 'b', date: '2026-10-08', time: '09:00' }),
        ev({ id: 'a', date: '2026-10-07', time: '18:00' }),
        ev({ id: 'c', date: '2026-10-07', time: '9:30' }),
        ev({ id: 'f', bezirk: 'Feldkirch' }),
        ev({ id: 'x', bezirk: 'Bregenz', instagramConsent: false }),
      ],
      WINDOW
    );
    expect(groups.map((g) => g.bezirk)).toEqual(['Dornbirn', 'Feldkirch']);
    expect(groups[0].events.map((e) => e.id)).toEqual(['c', 'a', 'b']);
    expect(groups[0].parts).toBe(1);
  });

  it('has no day label when a Bezirk fits into one carousel', () => {
    const nine = Array.from({ length: 9 }, (_, i) =>
      ev({ id: `e${i}`, date: `2026-10-0${5 + (i % 3)}` })
    );
    const groups = groupCarousels(nine, WINDOW);
    expect(groups).toHaveLength(1);
    expect(groups[0].daysLabel).toBe('');
  });

  it('splits by weekday without a day ever appearing in two carousels', () => {
    // Mon 3, Tue 3, Wed 4, Thu 2, Fri 1, Sun 2 = 15 events
    const perDay: Array<[string, number]> = [
      ['2026-10-05', 3],
      ['2026-10-06', 3],
      ['2026-10-07', 4],
      ['2026-10-08', 2],
      ['2026-10-09', 1],
      ['2026-10-11', 2],
    ];
    const events = perDay.flatMap(([date, n]) =>
      Array.from({ length: n }, (_, i) => ev({ id: `${date}-${i}`, date }))
    );
    const groups = groupCarousels(events, WINDOW);
    expect(groups.map((g) => g.events.length)).toEqual([6, 9]);
    expect(groups.map((g) => g.part)).toEqual([1, 2]);
    expect(groups.every((g) => g.parts === 2)).toBe(true);
    const dayOwner = new Map<string, number>();
    groups.forEach((g) =>
      g.events.forEach((e) => {
        expect(dayOwner.get(e.date as string) ?? g.part).toBe(g.part);
        dayOwner.set(e.date as string, g.part);
      })
    );
    expect(groups.map((g) => g.daysLabel)).toEqual([
      'am Montag und Dienstag',
      'am Mittwoch, Donnerstag, Freitag und Sonntag',
    ]);
  });

  it('balances the carousels instead of leaving a nearly empty last one', () => {
    // Mon 5, Tue 4, Wed 1: greedy would give 9 + 1, balanced gives 5 + 5
    const events = [
      ...Array.from({ length: 5 }, (_, i) => ev({ id: `mo${i}`, date: '2026-10-05' })),
      ...Array.from({ length: 4 }, (_, i) => ev({ id: `di${i}`, date: '2026-10-06' })),
      ev({ id: 'mi0', date: '2026-10-07' }),
    ];
    const groups = groupCarousels(events, WINDOW);
    expect(groups.map((g) => g.events.length)).toEqual([5, 5]);
    expect(groups.map((g) => g.daysLabel)).toEqual(['am Montag', 'am Dienstag und Mittwoch']);
  });

  it('splits a day with more than 9 events into Vormittag, Nachmittag and Abend', () => {
    const wed = [
      ...['08:00', '09:30', '10:00', '11:59'].map((time, i) => ev({ id: `v${i}`, time })),
      ...['12:00', '13:00', '14:00', '15:00', '16:00', '16:59'].map((time, i) =>
        ev({ id: `n${i}`, time })
      ),
      ...['17:00', '19:00', '20:00', '21:00'].map((time, i) => ev({ id: `a${i}`, time })),
    ];
    const groups = groupCarousels([...wed, ev({ id: 'do', date: '2026-10-08' })], WINDOW);
    expect(groups.map((g) => g.events.map((e) => e.id))).toEqual([
      ['v0', 'v1', 'v2', 'v3'],
      ['n0', 'n1', 'n2', 'n3', 'n4', 'n5'],
      ['a0', 'a1', 'a2', 'a3', 'do'],
    ]);
    expect(groups.map((g) => g.daysLabel)).toEqual([
      'am Mittwoch Vormittag',
      'am Mittwoch Nachmittag',
      'am Mittwoch Abend und Donnerstag',
    ]);
  });

  it('keeps two day parts together when they fit', () => {
    // Wed: Vormittag 2, Nachmittag 3, Abend 6
    const wed = [
      ...['09:00', '10:00'].map((time, i) => ev({ id: `v${i}`, time })),
      ...['13:00', '14:00', '15:00'].map((time, i) => ev({ id: `n${i}`, time })),
      ...['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'].map((time, i) =>
        ev({ id: `a${i}`, time })
      ),
    ];
    const groups = groupCarousels(wed, WINDOW);
    expect(groups.map((g) => g.daysLabel)).toEqual([
      'am Mittwoch Vormittag und Nachmittag',
      'am Mittwoch Abend',
    ]);
  });

  it('shows the days on the cover and in the caption instead of "Teil x von y"', () => {
    const events = [
      ...Array.from({ length: 5 }, (_, i) => ev({ id: `mo${i}`, date: '2026-10-05' })),
      ...Array.from({ length: 5 }, (_, i) => ev({ id: `di${i}`, date: '2026-10-06' })),
    ];
    const [first] = groupCarousels(events, WINDOW);
    expect(buildCoverModel(first, WINDOW).partLabel).toBe('am Montag');
    const caption = buildCarouselCaption(first, WINDOW);
    expect(caption).toContain('Events nächste Woche in Dornbirn am Montag');
    expect(caption).not.toContain('Teil 1 von');
  });

  it('does not leave a nearly empty second carousel for 10 events', () => {
    const ten = Array.from({ length: 10 }, (_, i) => ev({ id: `e${i}` }));
    const groups = groupCarousels(ten, WINDOW);
    expect(groups.map((g) => g.events.length)).toEqual([5, 5]);
    // All ten on Wednesday evening: the only case that still needs numbered parts.
    expect(groups.map((g) => g.daysLabel)).toEqual([
      'am Mittwoch Abend (Teil 1 von 2)',
      'am Mittwoch Abend (Teil 2 von 2)',
    ]);
  });

  it('keeps chronological order across the parts', () => {
    const ten = Array.from({ length: 10 }, (_, i) =>
      ev({ id: `e${i}`, time: `${String(8 + i).padStart(2, '0')}:00` })
    );
    expect(
      groupCarousels(ten, WINDOW)
        .flatMap((g) => g.events)
        .map((e) => e.id)
    ).toEqual(ten.map((e) => e.id));
  });
});

describe('carouselPostId', () => {
  it('has no suffix for part 1 and _p<n> afterwards', () => {
    expect(carouselPostId('Dornbirn', '2026-10-05', 1)).toBe('carousel_dornbirn_2026-10-05');
    expect(carouselPostId('Dornbirn', '2026-10-05', 2)).toBe('carousel_dornbirn_2026-10-05_p2');
  });
});

describe('buildCarouselCaption', () => {
  const group = (events: CarouselEvent[]) => ({
    bezirk: 'Dornbirn' as const,
    part: 1,
    parts: 1,
    events,
    daysLabel: '',
  });

  it('lists events with date, time, title and place plus call to action, bio hint and hashtags', () => {
    const caption = buildCarouselCaption(group([ev()]), WINDOW);
    expect(caption).toContain('Events nächste Woche in Dornbirn');
    expect(caption).toContain('• Mi, 7. Okt · 18:00 Uhr – Kakao Zeremonie (Studio Eins)');
    expect(caption).toContain(CAPTION_CTA);
    expect(caption).toContain(BIO_LINK_LINE);
    expect(caption).toContain('#deintribe');
    expect(caption).toContain('#dornbirn');
  });

  it('adds one block per event in slide order after the weekly summary', () => {
    const caption = buildCarouselCaption(
      group([
        ev({ title: 'Kakao Zeremonie', description: '<p>Ein warmer Abend mit Kakao.</p>' }),
        ev({ id: 'e2', title: 'Yoga Flow', description: 'Sanftes Yoga.' }),
      ]),
      WINDOW
    );
    const summary = caption.indexOf('• Mi, 7. Okt');
    const s2 = caption.indexOf('Slide 2: Kakao Zeremonie');
    const s3 = caption.indexOf('Slide 3: Yoga Flow');
    expect(summary).toBeGreaterThan(-1);
    expect(s2).toBeGreaterThan(summary);
    expect(s3).toBeGreaterThan(s2);
    expect(caption).toContain('Ein warmer Abend mit Kakao.');
    expect(caption).toContain('Sanftes Yoga.');
    expect(caption).toContain('📍');
    expect(caption.length).toBeLessThanOrEqual(CAPTION_MAX_LENGTH);
  });

  it('keeps nine long events within 2200 chars with every slide block shortened', () => {
    const events = Array.from({ length: 9 }, (_, i) =>
      ev({ id: `e${i}`, title: `Event ${i}`, description: 'Beschreibung '.repeat(200) })
    );
    const caption = buildCarouselCaption(group(events), WINDOW);
    expect(caption.length).toBeLessThanOrEqual(CAPTION_MAX_LENGTH);
    expect(caption).toContain('Slide 10: Event 8');
    expect(caption).toContain(BIO_LINK_LINE);
  });

  it('never exceeds 2200 chars and ends the list with the "more" line', () => {
    const events = Array.from({ length: 9 }, (_, i) =>
      ev({
        id: `e${i}`,
        title: `Ein sehr langer Veranstaltungstitel Nummer ${i} `.repeat(3),
        place: 'P'.repeat(300),
      })
    );
    const caption = buildCarouselCaption(group(events), WINDOW);
    expect(caption.length).toBeLessThanOrEqual(CAPTION_MAX_LENGTH);
    expect(caption).toContain('…und mehr auf www.deintribe.at');
    // The call to action is never what gets cut when the list is too long.
    expect(caption).toContain(CAPTION_CTA);
    expect(caption).toContain(BIO_LINK_LINE);
    expect(caption).toContain('#deintribe');
  });
});

describe('runWeeklyCarousels', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(SUNDAY);
  });
  afterEach(() => vi.useRealTimers());

  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status });
  }

  function makeHarness(
    opts: {
      enabled?: boolean;
      events?: CarouselEvent[];
      existing?: string[];
      fetchImpl?: (url: string, init?: RequestInit) => Response | Promise<Response>;
    } = {}
  ) {
    const posts = new Map<string, Record<string, unknown>>();
    for (const id of opts.existing ?? []) posts.set(id, {});
    const calls: string[] = [];
    let childCounter = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (opts.fetchImpl) return opts.fetchImpl(url, init);
      const body = new URLSearchParams(String(init?.body ?? ''));
      if (url.endsWith('/media') && init?.method === 'POST') {
        if (body.get('media_type') === 'CAROUSEL') {
          calls.push(`parent:${body.get('children')}`);
          return json({ id: 'parent1' });
        }
        childCounter += 1;
        calls.push(`child:${body.get('image_url')}:${body.get('is_carousel_item')}`);
        return json({ id: `child${childCounter}` });
      }
      if (url.includes('?fields=status_code')) {
        calls.push(`poll:${url.split('?')[0].split('/').pop()}`);
        return json({ status_code: 'FINISHED' });
      }
      if (url.endsWith('/media_publish')) {
        calls.push(`publish:${body.get('creation_id')}`);
        return json({ id: 'media1' });
      }
      if (url.includes('/media1?')) return json({ permalink: 'https://instagram.com/p/abc/' });
      return json({ error: { message: 'unexpected' } }, 500);
    });
    const notify = vi.fn(async () => undefined);
    const listEvents = vi.fn(async () => opts.events ?? [ev(), ev({ id: 'e2', time: '19:00' })]);
    const deps: CarouselDeps = {
      fetch: fetchMock as unknown as typeof fetch,
      accessToken: TOKEN,
      userId: 'IGUSER',
      isEnabled: async () => opts.enabled ?? true,
      listEvents,
      async createPost(id, record: CarouselPostRecord) {
        if (posts.has(id)) return false;
        posts.set(id, { ...record });
        return true;
      },
      async updatePost(id, patch) {
        posts.set(id, { ...posts.get(id), ...patch });
      },
      generateCoverImage: async (name) => `https://img/${name}.jpg`,
      generateEventImage: async (name) => `https://img/${name}.jpg`,
      notifyAdmins: notify,
    };
    return { deps, fetchMock, posts, notify, calls, listEvents };
  }

  it('does nothing when the kill switch is off', async () => {
    const h = makeHarness({ enabled: false });
    expect(await runWeeklyCarousels(h.deps)).toEqual({ status: 'disabled' });
    expect(h.listEvents).not.toHaveBeenCalled();
    expect(h.fetchMock).not.toHaveBeenCalled();
    expect(h.posts.size).toBe(0);
  });

  it('does not post when no event is eligible (no consent yet)', async () => {
    const h = makeHarness({ events: [ev({ instagramConsent: undefined })] });
    const out = await runWeeklyCarousels(h.deps);
    expect(out).toMatchObject({ status: 'done', results: [] });
    expect(h.fetchMock).not.toHaveBeenCalled();
  });

  it('runs children -> poll children -> parent -> poll parent -> publish in order', async () => {
    const h = makeHarness();
    const out = await runWeeklyCarousels(h.deps);
    expect(out).toMatchObject({
      status: 'done',
      results: [{ id: 'carousel_dornbirn_2026-10-05', outcome: 'published' }],
    });
    expect(h.calls).toEqual([
      'child:https://img/carousel_dornbirn_2026-10-05_0.jpg:true',
      'child:https://img/carousel_dornbirn_2026-10-05_1.jpg:true',
      'child:https://img/carousel_dornbirn_2026-10-05_2.jpg:true',
      'poll:child1',
      'poll:child2',
      'poll:child3',
      'parent:child1,child2,child3',
      'poll:parent1',
      'publish:parent1',
    ]);
    expect(h.posts.get('carousel_dornbirn_2026-10-05')).toMatchObject({
      type: 'carousel',
      status: 'published',
      igMediaId: 'media1',
      permalink: 'https://instagram.com/p/abc/',
      attempts: 1,
      eventIds: ['e1', 'e2'],
    });
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('sends the caption URL-encoded in the form body', async () => {
    const h = makeHarness();
    await runWeeklyCarousels(h.deps);
    const parentCall = h.fetchMock.mock.calls.find(([, init]) =>
      String(init?.body ?? '').includes('media_type=CAROUSEL')
    );
    const body = new URLSearchParams(String(parentCall?.[1]?.body));
    expect(body.get('caption')).toContain('Events nächste Woche in Dornbirn');
    expect(body.get('access_token')).toBe(TOKEN);
  });

  it('does not post twice when the post document already exists', async () => {
    const h = makeHarness({ existing: ['carousel_dornbirn_2026-10-05'] });
    const out = await runWeeklyCarousels(h.deps);
    expect(out).toMatchObject({
      results: [{ id: 'carousel_dornbirn_2026-10-05', outcome: 'duplicate' }],
    });
    expect(h.fetchMock).not.toHaveBeenCalled();
  });

  it('creates a second part for more than 9 events', async () => {
    const events = Array.from({ length: 10 }, (_, i) => ev({ id: `e${i}` }));
    const h = makeHarness({ events });
    const out = await runWeeklyCarousels(h.deps);
    expect(out).toMatchObject({
      results: [
        { id: 'carousel_dornbirn_2026-10-05', outcome: 'published' },
        { id: 'carousel_dornbirn_2026-10-05_p2', outcome: 'published' },
      ],
    });
  });

  it('marks failure, mails admins without leaking the token, and continues with other carousels', async () => {
    let first = true;
    const h = makeHarness({
      events: [ev(), ev({ id: 'f1', bezirk: 'Feldkirch' })],
      fetchImpl: (url, init) => {
        const body = new URLSearchParams(String(init?.body ?? ''));
        if (url.endsWith('/media') && body.get('is_carousel_item') === 'true' && first) {
          first = false;
          return json({ error: { message: `bad token ${TOKEN}` } }, 400);
        }
        if (url.endsWith('/media') && init?.method === 'POST') {
          return json({ id: body.get('media_type') === 'CAROUSEL' ? 'parent1' : 'c' });
        }
        if (url.includes('?fields=status_code')) return json({ status_code: 'FINISHED' });
        if (url.endsWith('/media_publish')) return json({ id: 'media1' });
        return json({ permalink: 'https://instagram.com/p/x/' });
      },
    });
    const out = await runWeeklyCarousels(h.deps);
    expect(out).toMatchObject({
      results: [
        { id: 'carousel_dornbirn_2026-10-05', outcome: 'failed' },
        { id: 'carousel_feldkirch_2026-10-05', outcome: 'published' },
      ],
    });
    const failed = h.posts.get('carousel_dornbirn_2026-10-05') as Record<string, unknown>;
    expect(failed.status).toBe('failed');
    expect(String(failed.error)).not.toContain(TOKEN);
    expect(h.notify).toHaveBeenCalledTimes(1);
    const [subject, text] = h.notify.mock.calls[0] as unknown as [string, string];
    expect(subject).toContain('Dornbirn');
    expect(text).not.toContain(TOKEN);
  });

  it('fails when a container reports ERROR and never publishes', async () => {
    const h = makeHarness({
      fetchImpl: (url, init) => {
        if (url.endsWith('/media') && init?.method === 'POST') return json({ id: 'c1' });
        if (url.includes('?fields=status_code')) {
          return json({ status_code: 'ERROR', status: 'bad image' });
        }
        return json({ id: 'should-not-happen' });
      },
    });
    const out = await runWeeklyCarousels(h.deps);
    expect(out).toMatchObject({ results: [{ outcome: 'failed' }] });
    expect(h.fetchMock.mock.calls.some(([u]) => String(u).endsWith('/media_publish'))).toBe(false);
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('polls until FINISHED using fake timers', async () => {
    let polls = 0;
    const h = makeHarness({
      events: [ev()],
      fetchImpl: (url, init) => {
        if (url.endsWith('/media') && init?.method === 'POST') {
          const body = new URLSearchParams(String(init.body));
          return json({ id: body.get('media_type') === 'CAROUSEL' ? 'parent1' : 'c' });
        }
        if (url.includes('?fields=status_code')) {
          polls += 1;
          return json({ status_code: polls < 3 ? 'IN_PROGRESS' : 'FINISHED' });
        }
        if (url.endsWith('/media_publish')) return json({ id: 'media1' });
        return json({ permalink: null });
      },
    });
    const promise = runWeeklyCarousels(h.deps);
    await vi.runAllTimersAsync();
    const out = await promise;
    expect(out).toMatchObject({ results: [{ outcome: 'published' }] });
  });
});

describe('carousel collaborators', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(SUNDAY);
  });
  afterEach(() => vi.useRealTimers());

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  function run(
    handles: Record<string, string | null>,
    parentResponses: Response[] = [],
    tagHandles?: Record<string, string[]>
  ) {
    const queue = [...parentResponses];
    const list = ['a', 'b', 'c', 'd', 'e'].map((id, i) =>
      ev({ id, createdBy: `u_${id}`, time: `1${i}:00` } as Partial<CarouselEvent>)
    );
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const body = new URLSearchParams(String(init?.body ?? ''));
      if (url.endsWith('/media') && init?.method === 'POST') {
        if (body.get('media_type') === 'CAROUSEL') return queue.shift() ?? json({ id: 'parent1' });
        return json({ id: `child-${body.get('image_url')}` });
      }
      if (url.includes('?fields=status_code')) return json({ status_code: 'FINISHED' });
      if (url.endsWith('/media_publish')) return json({ id: 'media1' });
      return json({ permalink: 'https://instagram.com/p/abc/' });
    });
    const posts = new Map<string, Record<string, unknown>>();
    const deps: CarouselDeps = {
      fetch: fetchMock as unknown as typeof fetch,
      accessToken: TOKEN,
      userId: 'IGUSER',
      isEnabled: async () => true,
      listEvents: async () => list,
      async createPost(id, record: CarouselPostRecord) {
        posts.set(id, { ...record });
        return true;
      },
      async updatePost(id, patch) {
        posts.set(id, { ...posts.get(id), ...patch });
      },
      getOrganizerHandle: async (event) => handles[String(event.createdBy)] ?? null,
      ...(tagHandles
        ? {
            getTagHandles: async (event: CarouselEvent) =>
              tagHandles[String(event.createdBy)] ?? [],
          }
        : {}),
      generateCoverImage: async (name) => `https://img/${name}.jpg`,
      generateEventImage: async (name) => `https://img/${name}.jpg`,
      notifyAdmins: async () => undefined,
    };
    const children = () =>
      fetchMock.mock.calls
        .map(([, init]) => new URLSearchParams(String(init?.body ?? '')))
        .filter((b) => b.get('is_carousel_item') === 'true');
    const parents = () =>
      fetchMock.mock.calls
        .map(([, init]) => new URLSearchParams(String(init?.body ?? '')))
        .filter((b) => b.get('media_type') === 'CAROUSEL');
    return { deps, parents, children, posts };
  }

  it('sends at most 3 distinct collaborators, no user_tags, and mentions all handles', async () => {
    const h = run({ u_a: '@one', u_b: '@two', u_c: '@one', u_d: '@three', u_e: '@four' });
    await runWeeklyCarousels(h.deps);
    const [parent] = h.parents();
    expect(JSON.parse(parent.get('collaborators') as string)).toEqual(['one', 'two', 'three']);
    expect(parent.has('user_tags')).toBe(false);
    expect(parent.get('caption')).toContain('Mit @one @two @three @four');
    expect(parent.get('caption')?.length).toBeLessThanOrEqual(2200);
    expect(h.posts.values().next().value).toMatchObject({ collaboratorInvited: true });
  });

  it('tags the extra names on their slide and keeps the cap of 3 collaborators', async () => {
    const h = run({}, [], { u_a: ['@one', '@one_b'], u_b: ['@two'], u_c: ['@three'] });
    await runWeeklyCarousels(h.deps);
    const [parent] = h.parents();
    expect(JSON.parse(parent.get('collaborators') as string)).toEqual(['one', 'one_b', 'two']);
    expect(parent.get('caption')).toContain('Mit @one @one_b @two @three');
    const slide = h.children()[1];
    const tags = JSON.parse(slide.get('user_tags') as string);
    expect(tags.map((t: { username: string }) => t.username)).toEqual(['one', 'one_b']);
    expect(tags[0].y).not.toBe(tags[1].y);
  });

  it('tags each organizer on their own slide, never on the cover', async () => {
    const h = run({ u_a: '@one', u_c: '@three' });
    await runWeeklyCarousels(h.deps);
    const kids = h.children();
    expect(kids).toHaveLength(6);
    const tags = kids.map((k) =>
      k.has('user_tags') ? JSON.parse(k.get('user_tags') as string) : null
    );
    expect(tags[0]).toBeNull();
    expect(tags[1]).toEqual([expect.objectContaining({ username: 'one' })]);
    expect(tags[2]).toBeNull();
    expect(tags[3]).toEqual([expect.objectContaining({ username: 'three' })]);
    expect(tags.slice(4)).toEqual([null, null]);
  });

  it('retries a slide without the tag when Instagram rejects the username', async () => {
    const h = run({ u_a: '@one' });
    const real = h.deps.fetch;
    let rejected = false;
    h.deps.fetch = (async (url: string, init?: RequestInit) => {
      if (!rejected && String(init?.body ?? '').includes('user_tags')) {
        rejected = true;
        return json({ error: { message: 'bad', code: 110, error_subcode: 2207018 } }, 400);
      }
      return real(url, init);
    }) as unknown as typeof fetch;
    const result = await runWeeklyCarousels(h.deps);
    expect(result).toMatchObject({ results: [{ outcome: 'published' }] });
  });

  it('sends no collaborators when nobody has a handle', async () => {
    const h = run({});
    await runWeeklyCarousels(h.deps);
    const [parent] = h.parents();
    expect(parent.has('collaborators')).toBe(false);
    expect(parent.get('caption')).not.toContain('Mit @');
  });

  it('retries the parent once without collaborators on 110/2207018', async () => {
    const h = run({ u_a: '@one' }, [
      json({ error: { message: 'Invalid user id', code: 110, error_subcode: 2207018 } }, 400),
    ]);
    const result = await runWeeklyCarousels(h.deps);
    expect(result).toMatchObject({ results: [{ outcome: 'published' }] });
    const parents = h.parents();
    expect(parents).toHaveLength(2);
    expect(parents[0].has('collaborators')).toBe(true);
    expect(parents[1].has('collaborators')).toBe(false);
    expect(parents[1].get('caption')).toContain('Mit @one');
    expect(h.posts.values().next().value).toMatchObject({
      collaboratorInvited: false,
      inviteFallbackReason: expect.stringContaining('110/2207018'),
    });
  });

  it('does not retry on other errors', async () => {
    const h = run({ u_a: '@one' }, [json({ error: { message: 'x', code: 1 } }, 500)]);
    const result = await runWeeklyCarousels(h.deps);
    expect(result).toMatchObject({ results: [{ outcome: 'failed' }] });
    expect(h.parents()).toHaveLength(1);
  });
});

describe('previewWeeklyCarousels', () => {
  const base = (events: CarouselEvent[], over: Record<string, unknown> = {}) => ({
    listEvents: vi.fn(async () => events),
    getPostStatus: vi.fn(async () => null as string | null),
    now: () => SUNDAY,
    ...over,
  });

  it('shows the groups, caption and handles without any side effects', async () => {
    const deps = base([ev(), ev({ id: 'e2', bezirk: 'Feldkirch', title: 'Yoga' })], {
      getOrganizerHandle: vi.fn(async (e: CarouselEvent) => (e.id === 'e1' ? '@kakao' : null)),
    });
    const preview = await previewWeeklyCarousels(deps);

    expect(preview.window).toEqual(WINDOW);
    expect(preview.groups.map((g) => g.bezirk)).toEqual(['Dornbirn', 'Feldkirch']);
    const dornbirn = preview.groups[0];
    expect(dornbirn.postId).toBe(carouselPostId('Dornbirn', WINDOW.start, 1));
    expect(dornbirn.events[0]).toMatchObject({ id: 'e1', organizerHandle: '@kakao' });
    expect(dornbirn.caption).toContain('Kakao Zeremonie');
    expect(dornbirn.caption).toContain('@kakao');
    expect(dornbirn.cover.eventCount).toBe(1);
  });

  it('reports an existing post record so it is not offered again', async () => {
    const deps = base([ev()], { getPostStatus: vi.fn(async () => 'failed') });
    const preview = await previewWeeklyCarousels(deps);
    expect(preview.groups[0].existingStatus).toBe('failed');
  });

  it('skips events without consent and returns no groups', async () => {
    const preview = await previewWeeklyCarousels(base([ev({ instagramConsent: false })]));
    expect(preview.groups).toEqual([]);
  });

  it('does not fail when a handle lookup throws', async () => {
    const deps = base([ev()], {
      getOrganizerHandle: vi.fn(async () => {
        throw new Error('boom');
      }),
    });
    const preview = await previewWeeklyCarousels(deps);
    expect(preview.groups[0].events[0].organizerHandle).toBeNull();
  });
});

describe('summarizeCandidates', () => {
  it('counts each event of the week under the first rule that excludes it', () => {
    const summary = summarizeCandidates(
      [
        ev({ id: 'ok' }),
        ev({ id: 'no-consent', instagramConsent: undefined }),
        ev({ id: 'online', isOnline: true }),
        ev({ id: 'wien', bezirk: 'Wien', title: 'Wiener Event' }),
        ev({ id: 'draft', status: 'draft' }),
        ev({ id: 'next-week', date: '2026-10-14' }), // outside the window
        ev({ id: 'outside', date: '2026-11-20' }),
      ],
      WINDOW
    );
    expect(summary).toMatchObject({
      total: 5,
      eligible: 1,
      notApproved: 1,
      withoutConsent: 1,
      online: 1,
      otherRegion: 1,
    });
    expect(summary.details.otherRegion).toEqual([
      { id: 'wien', title: 'Wiener Event', date: '2026-10-07', bezirk: 'Wien' },
    ]);
    expect(summary.details.withoutConsent.map((e) => e.id)).toEqual(['no-consent']);
  });
});

describe('Grenznahe carousel', () => {
  it('gets its own carousel with a readable name', () => {
    const groups = groupCarousels(
      [ev({ id: 'g1', bezirk: 'Grenznahe' }), ev({ id: 'd1', bezirk: 'Dornbirn' })],
      WINDOW
    );
    expect(groups.map((g) => g.bezirk)).toEqual(['Dornbirn', 'Grenznahe']);
    const grenznahe = groups[1];
    expect(buildCarouselCaption(grenznahe, WINDOW)).toContain(
      'Events nächste Woche in der Umgebung'
    );
    expect(carouselPostId('Grenznahe', WINDOW.start, 1)).toBe('carousel_grenznahe_2026-10-05');
  });

  it('shows the readable name in the dry run', async () => {
    const preview = await previewWeeklyCarousels({
      listEvents: vi.fn(async () => [ev({ bezirk: 'Grenznahe' })]),
      getPostStatus: vi.fn(async () => null),
      now: () => SUNDAY,
    });
    expect(preview.groups[0].label).toBe('Umgebung');
    expect(preview.groups[0].cover.bezirk).toBe('in der Umgebung');
  });

  it('writes the kind word on the cover: "im Bezirk Dornbirn"', () => {
    const [g] = groupCarousels([ev()], WINDOW);
    expect(buildCoverModel(g, WINDOW).bezirk).toBe('im Bezirk Dornbirn');
  });
});

describe('region gate (Vorarlberg only)', () => {
  it('includes Vorarlberg and legacy events, excludes other regions', () => {
    expect(
      isCarouselEligible(ev({ regionId: 'vorarlberg' } as Partial<CarouselEvent>), WINDOW)
    ).toBe(true);
    expect(isCarouselEligible(ev(), WINDOW)).toBe(true);
    expect(isCarouselEligible(ev({ regionId: 'tirol' } as Partial<CarouselEvent>), WINDOW)).toBe(
      false
    );
  });

  it('keeps Tirol events out of the groups and reports them as region exclusion', () => {
    const events = [ev({ id: 'v' }), ev({ id: 't', regionId: 'tirol' } as Partial<CarouselEvent>)];
    const groups = groupCarousels(events, WINDOW);
    expect(groups.flatMap((g) => g.events.map((e) => e.id))).toEqual(['v']);
    const summary = summarizeCandidates(events, WINDOW);
    expect(summary).toMatchObject({ total: 2, eligible: 1, regionExcluded: 1, otherRegion: 0 });
    expect(summary.details.regionExcluded.map((e) => e.id)).toEqual(['t']);
  });
});

describe('Bodensee carousel (regional account)', () => {
  const bo = (over: Partial<CarouselEvent> = {}) =>
    ev({ regionId: 'bodensee', bezirk: 'Landkreis Konstanz', city: 'Konstanz', ...over });

  it('takes its Bezirke from the register, Vorarlberg keeps its list incl. Grenznahe', () => {
    expect(carouselBezirkeFor('bodensee')).toEqual([
      'Landkreis Konstanz',
      'Bodenseekreis',
      'Landkreis Lindau (Bodensee)',
    ]);
    expect(carouselBezirkeFor('vorarlberg')).toEqual(CAROUSEL_BEZIRKE);
    expect(carouselBezirkeFor()).toContain('Grenznahe');
    expect(INSTAGRAM_SCHEDULED_REGION_IDS).toEqual([
      'vorarlberg',
      'bodensee',
      'allgaeu',
      'steiermark',
      'oberschwaben',
    ]);
  });

  it('groups one carousel per Landkreis, with the same splitting as Vorarlberg', () => {
    const ten = Array.from({ length: 10 }, (_, i) => bo({ id: `k${i}` }));
    const groups = groupCarousels(
      [...ten, bo({ id: 'l1', bezirk: 'Landkreis Lindau (Bodensee)' })],
      WINDOW,
      'bodensee'
    );
    expect(groups.map((g) => [g.bezirk, g.part, g.events.length])).toEqual([
      ['Landkreis Konstanz', 1, 5],
      ['Landkreis Konstanz', 2, 5],
      ['Landkreis Lindau (Bodensee)', 1, 1],
    ]);
    expect(groups.every((g) => g.regionId === 'bodensee')).toBe(true);
  });

  it('never mixes regions: matched by regionId and Bezirk', () => {
    const events = [
      ev({ id: 'v' }),
      bo({ id: 'b' }),
      // Bodensee Bezirk, but the event belongs to Vorarlberg (no regionId): not Bodensee's
      ev({ id: 'wrong-region', bezirk: 'Bodenseekreis' }),
      // Bodensee event with a Vorarlberg Bezirk: in neither carousel
      bo({ id: 'wrong-bezirk', bezirk: 'Dornbirn' }),
    ];
    const ids = (regionId?: string) =>
      groupCarousels(events, WINDOW, regionId).flatMap((g) => g.events.map((e) => e.id));
    expect(ids()).toEqual(['v']);
    expect(ids('bodensee')).toEqual(['b']);
    expect(summarizeCandidates(events, WINDOW, 'bodensee')).toMatchObject({
      eligible: 1,
      regionExcluded: 2,
      otherRegion: 1,
    });
  });

  it('prefixes post ids with the region; Vorarlberg ids are unchanged', () => {
    expect(carouselPostId('Landkreis Konstanz', WINDOW.start, 1, 'bodensee')).toBe(
      'carousel_bodensee_landkreiskonstanz_2026-10-05'
    );
    expect(carouselPostId('Landkreis Lindau (Bodensee)', WINDOW.start, 2, 'bodensee')).toBe(
      'carousel_bodensee_landkreislindaubodensee_2026-10-05_p2'
    );
    expect(carouselPostId('Dornbirn', WINDOW.start, 1, 'vorarlberg')).toBe(
      'carousel_dornbirn_2026-10-05'
    );
  });

  it('writes grammatical German for Landkreise', () => {
    expect(bezirkInPhrase('Landkreis Konstanz', 'bodensee')).toBe('im Landkreis Konstanz');
    expect(bezirkInPhrase('Bodenseekreis', 'bodensee')).toBe('im Bodenseekreis');
    expect(bezirkInPhrase('Landkreis Lindau (Bodensee)', 'bodensee')).toBe('im Landkreis Lindau');
    expect(bezirkCoverPhrase('Landkreis Lindau (Bodensee)', 'bodensee')).toBe(
      'im Landkreis Lindau'
    );
    expect(bezirkCoverPhrase('Bodenseekreis', 'bodensee')).toBe('im Bodenseekreis');
    expect(bezirkLabel('Landkreis Lindau (Bodensee)', 'bodensee')).toBe('Landkreis Lindau');
    // Vorarlberg unchanged
    expect(bezirkInPhrase('Dornbirn')).toBe('in Dornbirn');
    expect(bezirkCoverPhrase('Dornbirn')).toBe('im Bezirk Dornbirn');
    expect(bezirkCoverPhrase('Grenznahe')).toBe('in der Umgebung');
    expect(bezirkLabel('Grenznahe')).toBe('Umgebung');
  });

  it('builds caption and cover with the German domain and no Vorarlberg wording', () => {
    const [group] = groupCarousels([bo()], WINDOW, 'bodensee');
    const caption = buildCarouselCaption(group, WINDOW);
    expect(caption).toContain('Events nächste Woche im Landkreis Konstanz');
    expect(caption).toContain('www.deintribe.de');
    expect(caption).not.toContain('deintribe.at');
    expect(caption).toContain('#konstanz');
    expect(caption).not.toMatch(/vorarlberg/i);
    const cover = buildCoverModel(group, WINDOW);
    expect(cover).toMatchObject({
      bezirk: 'im Landkreis Konstanz',
      siteDomain: 'www.deintribe.de',
    });
    const layout = JSON.stringify(buildCoverLayout(cover, 'carousel'));
    expect(layout).toContain('www.deintribe.de');
    expect(layout).not.toMatch(/vorarlberg|deintribe\.at/i);
  });

  it('cuts a long Bodensee caption with the German "more" line', () => {
    const events = Array.from({ length: 9 }, (_, i) =>
      bo({ id: `e${i}`, title: `Sehr langer Titel ${i} `.repeat(3), city: 'P'.repeat(300) })
    );
    const [group] = groupCarousels(events, WINDOW, 'bodensee');
    const caption = buildCarouselCaption(group, WINDOW);
    expect(caption.length).toBeLessThanOrEqual(CAPTION_MAX_LENGTH);
    expect(caption).toContain('…und mehr auf www.deintribe.de');
  });

  it('keeps the Vorarlberg cover model exactly as before (no siteDomain key)', () => {
    const [group] = groupCarousels([ev()], WINDOW);
    expect(buildCoverModel(group, WINDOW)).toEqual({
      heading: 'Events nächste Woche',
      bezirk: 'im Bezirk Dornbirn',
      dateRange: '5. – 11. Okt 2026',
      partLabel: '',
      eventCount: 1,
    });
  });

  describe('runWeeklyCarousels per region', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      vi.setSystemTime(SUNDAY);
    });
    afterEach(() => vi.useRealTimers());

    function harness(events: CarouselEvent[], userId = 'IGUSER') {
      const posts = new Map<string, Record<string, unknown>>();
      const media: URLSearchParams[] = [];
      const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
        const body = new URLSearchParams(String(init?.body ?? ''));
        const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
        if (url.endsWith('/media') && init?.method === 'POST') {
          media.push(body);
          return ok({ id: body.get('media_type') === 'CAROUSEL' ? 'parent1' : 'child' });
        }
        if (url.includes('?fields=status_code')) return ok({ status_code: 'FINISHED' });
        if (url.endsWith('/media_publish')) return ok({ id: 'media1' });
        return ok({ permalink: 'https://instagram.com/p/abc/' });
      });
      const deps: CarouselDeps = {
        fetch: fetchMock as unknown as typeof fetch,
        accessToken: TOKEN,
        userId,
        isEnabled: async () => true,
        listEvents: async () => events,
        async createPost(id, record) {
          if (posts.has(id)) return false;
          posts.set(id, { ...record });
          return true;
        },
        async updatePost(id, patch) {
          posts.set(id, { ...posts.get(id), ...patch });
        },
        generateCoverImage: async (name) => `https://img/${name}.jpg`,
        generateEventImage: async (name) => `https://img/${name}.jpg`,
        notifyAdmins: vi.fn(async () => undefined),
      };
      return { deps, posts, media, fetchMock };
    }

    it('posts Bodensee carousels with the regional account and region-tagged records', async () => {
      const h = harness([ev({ id: 'v' }), bo({ id: 'b' })], 'BODENSEE_IG');
      const out = await runWeeklyCarousels(h.deps, 'bodensee');
      expect(out).toMatchObject({
        results: [{ id: 'carousel_bodensee_landkreiskonstanz_2026-10-05', outcome: 'published' }],
      });
      expect(h.posts.get('carousel_bodensee_landkreiskonstanz_2026-10-05')).toMatchObject({
        regionId: 'bodensee',
        bezirk: 'Landkreis Konstanz',
        eventIds: ['b'],
      });
      expect(String(h.fetchMock.mock.calls[0][0])).toContain('BODENSEE_IG/media');
      expect(h.media[0].get('image_url')).toBe(
        'https://img/carousel_bodensee_landkreiskonstanz_2026-10-05_0.jpg'
      );
      const caption = h.media.find((b) => b.get('media_type') === 'CAROUSEL')?.get('caption');
      expect(caption).toContain('im Landkreis Konstanz');
      expect(caption).not.toMatch(/vorarlberg/i);
    });

    it('leaves Vorarlberg records without a regionId field (unchanged)', async () => {
      const h = harness([ev({ id: 'v' }), bo({ id: 'b' })]);
      await runWeeklyCarousels(h.deps);
      expect([...h.posts.keys()]).toEqual(['carousel_dornbirn_2026-10-05']);
      expect(h.posts.get('carousel_dornbirn_2026-10-05')).not.toHaveProperty('regionId');
    });
  });
});

describe('runForRegions', () => {
  it('skips regions without account, survives a crashing region, keeps the order', async () => {
    const ran: string[] = [];
    const results = await runForRegions(
      ['vorarlberg', 'tirol', 'bodensee', 'wien'],
      async (regionId) => {
        if (regionId === 'tirol') return null;
        if (regionId === 'bodensee') throw new Error('Firestore down');
        return { regionId };
      },
      async (deps) => {
        ran.push(deps.regionId);
        return 'ok';
      }
    );
    expect(ran).toEqual(['vorarlberg', 'wien']);
    expect(results).toEqual([
      { regionId: 'vorarlberg', status: 'ran', outcome: 'ok' },
      { regionId: 'tirol', status: 'no-account' },
      { regionId: 'bodensee', status: 'error', error: 'Firestore down' },
      { regionId: 'wien', status: 'ran', outcome: 'ok' },
    ]);
  });

  it('a run that throws does not stop the next region', async () => {
    const results = await runForRegions(
      ['vorarlberg', 'bodensee'],
      async (regionId) => regionId,
      async (regionId) => {
        if (regionId === 'vorarlberg') throw new Error('boom');
        return regionId;
      }
    );
    expect(results.map((r) => r.status)).toEqual(['error', 'ran']);
  });
});
