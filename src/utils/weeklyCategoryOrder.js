import { getEventOccurrences } from './eventOccurrences';
import { getRollingRange } from './calendarFilterState';
import { isOccurrencePast } from './pastEvents';
import { sortCategoriesByCount } from './filterFacetCounts';

// Order of the category bubbles (start page filter + welcome pop-up), Trello 3zDnQaN2:
// the category with the most events comes first, and the order is updated once a week.
//
// On the first visit of an ISO week the ranking is computed from the events of the next
// ROLLING_DAYS (what the start page shows by default) and remembered in localStorage for
// that week, per region / combined view. During the week it is reused, so the bubbles do
// not jump around when the month, a filter or a single new event changes the counts. A
// category that is not in the remembered order (new this week) goes to the end; ties keep
// the incoming (registry) order.

// v2: v1 shared one snapshot between Vorarlberg and the neutral country-wide start view.
export const WEEKLY_CATEGORY_ORDER_KEY = 'weeklyCategoryOrder:v2';

/**
 * Snapshot key of the calendar the visitor looks at: the combined view's slug, the neutral
 * country-wide start view per country (`start:AT`; there `regionId` is only the Vorarlberg
 * fallback), otherwise the region. Every region keeps its own order (Trello 3zDnQaN2).
 */
export function categoryOrderScope({ regionId, isNational, combinedView, combinedRegions } = {}) {
  if (combinedView?.slug) return combinedView.slug;
  if (isNational) {
    const countries = [...new Set((combinedRegions || []).map((r) => r?.country).filter(Boolean))];
    return `start:${countries.sort().join('+') || 'all'}`;
  }
  return regionId || 'default';
}

/** ISO week of `date` in local time, e.g. "2026-W50". */
export function isoWeekKey(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - day + 3); // Thursday of this week decides the year
  const year = d.getFullYear();
  const dayOfYear = Math.round((d.getTime() - new Date(year, 0, 1).getTime()) / 86400000);
  const week = 1 + Math.floor(dayOfYear / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** Upcoming occurrences per category within the default rolling range. */
export function countUpcomingByCategory(events, now = new Date()) {
  const { from, to } = getRollingRange(now);
  const counts = {};
  for (const event of events || []) {
    if (!event?.category) continue;
    for (const o of getEventOccurrences(event)) {
      if (o.date < from || o.date > to || isOccurrencePast(o, now)) continue;
      counts[event.category] = (counts[event.category] || 0) + 1;
    }
  }
  return counts;
}

function readStore(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(WEEKLY_CATEGORY_ORDER_KEY) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Returns `categories` in this week's order. `scope` separates regions / combined views;
 * `ready` = false (events still loading) never writes a snapshot.
 */
export function orderCategoriesWeekly(
  categories,
  events,
  { scope = 'default', now = new Date(), storage = defaultStorage(), ready = true } = {}
) {
  const week = isoWeekKey(now);
  const stored = readStore(storage);
  const orders = stored?.week === week && stored.orders ? stored.orders : {};
  let order = Array.isArray(orders[scope]) ? orders[scope] : null;

  if (!order) {
    const counts = countUpcomingByCategory(events, now);
    const ranked = sortCategoriesByCount(categories, counts);
    if (!ready || ranked.length === 0) return ranked;
    order = ranked;
    try {
      storage?.setItem(
        WEEKLY_CATEGORY_ORDER_KEY,
        JSON.stringify({ week, orders: { ...orders, [scope]: order } })
      );
    } catch {
      // Storage full / blocked: the order is simply recomputed next time.
    }
  }

  const rank = new Map(order.map((name, i) => [name, i]));
  return [...categories].sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity) || 0);
}
