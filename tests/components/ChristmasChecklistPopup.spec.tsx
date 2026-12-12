import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ChristmasChecklistPopup from '../../src/components/ChristmasChecklistPopup';
import {
  CHECKLIST_END_MS,
  CHECKLIST_MIN_GAP_MS,
  CHECKLIST_STORAGE_KEY,
  nextChecklistState,
  parseChecklistState,
  shouldShowChecklist,
} from '../../src/lib/christmasChecklist';

const T0 = new Date(2026, 11, 12, 10, 0, 0).getTime();

describe('shouldShowChecklist', () => {
  it('shows for a new visitor and stops at 14:00 on the day of the party', () => {
    expect(shouldShowChecklist(null, T0)).toBe(true);
    expect(shouldShowChecklist(null, CHECKLIST_END_MS - 1)).toBe(true);
    expect(shouldShowChecklist(null, CHECKLIST_END_MS)).toBe(false);
  });

  it('allows at most 3 per day with a minimum gap, and starts over the next day', () => {
    let s = nextChecklistState(null, T0);
    expect(shouldShowChecklist(s, T0 + 60_000)).toBe(false);
    let t = T0 + CHECKLIST_MIN_GAP_MS;
    expect(shouldShowChecklist(s, t)).toBe(true);
    s = nextChecklistState(s, t);
    t += CHECKLIST_MIN_GAP_MS;
    s = nextChecklistState(s, t);
    expect(s.count).toBe(3);
    expect(shouldShowChecklist(s, t + 5 * CHECKLIST_MIN_GAP_MS)).toBe(false);
    const tomorrow = new Date(2026, 11, 13, 9, 0, 0).getTime();
    expect(shouldShowChecklist(s, tomorrow)).toBe(true);
  });

  it('treats broken storage values as never seen', () => {
    expect(parseChecklistState('nope')).toBeNull();
    expect(parseChecklistState('{"day":1}')).toBeNull();
  });
});

describe('ChristmasChecklistPopup', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(T0);
    window.localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <ChristmasChecklistPopup />
      </MemoryRouter>
    );

  it('shows the list after the delay and counts the showing', () => {
    renderAt('/');
    expect(screen.queryByTestId('xmas-check')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('xmas-check-list').querySelectorAll('li')).toHaveLength(6);
    expect(JSON.parse(window.localStorage.getItem(CHECKLIST_STORAGE_KEY) as string).count).toBe(1);
  });

  it('stays away on the Weihnachtsfeier page, in the admin area and after the party starts', () => {
    renderAt('/weihnachtsfeier');
    renderAt('/admin');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByTestId('xmas-check')).toBeNull();
    vi.setSystemTime(CHECKLIST_END_MS + 1000);
    renderAt('/');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByTestId('xmas-check')).toBeNull();
  });

  it('preview parameter always shows it', () => {
    window.localStorage.setItem(
      CHECKLIST_STORAGE_KEY,
      JSON.stringify({ day: 'x', count: 9, lastAt: T0 })
    );
    renderAt('/?mitbringliste=1');
    expect(screen.getByTestId('xmas-check')).toBeTruthy();
  });
});
