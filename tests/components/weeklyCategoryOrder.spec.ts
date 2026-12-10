import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  categoryOrderScope,
  isoWeekKey,
  orderCategoriesWeekly,
  WEEKLY_CATEGORY_ORDER_KEY,
} from '../../src/utils/weeklyCategoryOrder';

// Wednesday, 9 December 2026 (ISO week 50).
const WEDNESDAY = new Date(2026, 11, 9, 10, 0);

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const ev = (category: string, date: string) => ({
  id: `${category}-${date}`,
  category,
  date,
  time: '18:00',
});

// Yoga 1, Kakao 3, Tanz 2 events in the coming days.
const EVENTS = [
  ev('Yoga', '2026-12-12'),
  ev('Kakao', '2026-12-11'),
  ev('Kakao', '2026-12-14'),
  ev('Kakao', '2026-12-20'),
  ev('Tanz', '2026-12-13'),
  ev('Tanz', '2026-12-15'),
];
const CATEGORIES = ['Yoga', 'Kakao', 'Tanz', 'Musik'];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(WEDNESDAY);
});
afterEach(() => vi.useRealTimers());

describe('isoWeekKey', () => {
  it('uses ISO weeks (Monday start, year of the Thursday)', () => {
    expect(isoWeekKey(new Date(2026, 11, 7))).toBe('2026-W50'); // Monday
    expect(isoWeekKey(new Date(2026, 11, 13))).toBe('2026-W50'); // Sunday
    expect(isoWeekKey(new Date(2026, 11, 14))).toBe('2026-W51');
    expect(isoWeekKey(new Date(2027, 0, 1))).toBe('2026-W53');
    expect(isoWeekKey(new Date(2025, 11, 29))).toBe('2026-W01');
  });
});

describe('orderCategoriesWeekly', () => {
  it('puts the category with the most events first, ties keep the registry order', () => {
    const storage = memoryStorage();
    expect(orderCategoriesWeekly(CATEGORIES, EVENTS, { now: WEDNESDAY, storage })).toEqual([
      'Kakao',
      'Tanz',
      'Yoga',
      'Musik',
    ]);
  });

  it('keeps the order for the rest of the week even when the counts change', () => {
    const storage = memoryStorage();
    orderCategoriesWeekly(CATEGORIES, EVENTS, { now: WEDNESDAY, storage });
    const moreYoga = [...EVENTS, ...[16, 17, 18, 19].map((d) => ev('Yoga', `2026-12-${d}`))];
    const saturday = new Date(2026, 11, 12, 9, 0);
    expect(orderCategoriesWeekly(CATEGORIES, moreYoga, { now: saturday, storage })).toEqual([
      'Kakao',
      'Tanz',
      'Yoga',
      'Musik',
    ]);
    // Next Monday the order is recomputed.
    const monday = new Date(2026, 11, 14, 9, 0);
    expect(orderCategoriesWeekly(CATEGORIES, moreYoga, { now: monday, storage })[0]).toBe('Yoga');
  });

  it("appends a category that is not in this week's order", () => {
    const storage = memoryStorage();
    orderCategoriesWeekly(['Yoga', 'Kakao'], EVENTS, { now: WEDNESDAY, storage });
    expect(
      orderCategoriesWeekly(['Tanz', 'Yoga', 'Kakao'], EVENTS, { now: WEDNESDAY, storage })
    ).toEqual(['Kakao', 'Yoga', 'Tanz']);
  });

  it('keeps a separate order per region and does not remember one while loading', () => {
    const storage = memoryStorage();
    orderCategoriesWeekly(CATEGORIES, [], { now: WEDNESDAY, storage, ready: false });
    expect(storage.getItem(WEEKLY_CATEGORY_ORDER_KEY)).toBeNull();

    orderCategoriesWeekly(CATEGORIES, EVENTS, { now: WEDNESDAY, storage, scope: 'vorarlberg' });
    const berlin = [ev('Musik', '2026-12-12'), ev('Musik', '2026-12-13')];
    expect(
      orderCategoriesWeekly(CATEGORIES, berlin, { now: WEDNESDAY, storage, scope: 'berlin' })[0]
    ).toBe('Musik');
    expect(
      orderCategoriesWeekly(CATEGORIES, berlin, { now: WEDNESDAY, storage, scope: 'vorarlberg' })[0]
    ).toBe('Kakao');
  });
});

describe('categoryOrderScope', () => {
  it('follows the region, the combined view and the neutral country start view', () => {
    expect(categoryOrderScope({ regionId: 'vorarlberg' })).toBe('vorarlberg');
    expect(categoryOrderScope({ regionId: 'allgaeu' })).toBe('allgaeu');
    expect(
      categoryOrderScope({
        regionId: 'vorarlberg',
        isNational: true,
        combinedView: { slug: 'oesterreich' },
      })
    ).toBe('oesterreich');
    // Neutral start view: regionId is only the Vorarlberg fallback.
    expect(
      categoryOrderScope({
        regionId: 'vorarlberg',
        isNational: true,
        combinedRegions: [{ country: 'CH' }, { country: 'LI' }, { country: 'CH' }],
      })
    ).toBe('start:CH+LI');
  });
});
