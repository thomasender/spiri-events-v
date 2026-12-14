import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import StoryTicker from '../../src/components/StoryTicker';
import { STORY_TICKER_CLOSED_KEY } from '../../src/utils/communityStories';

const mockStories = vi.hoisted(() => ({
  items: [] as Record<string, unknown>[],
  regionIds: [] as unknown[],
}));
const mockLabels = vi.hoisted(() => ({ multiRegion: false }));

vi.mock('../../src/hooks/useCommunityStories', () => ({
  usePublicStories: (regionId: unknown) => {
    mockStories.regionIds.push(regionId);
    return { items: mockStories.items, loading: false };
  },
}));

vi.mock('../../src/hooks/useRegionLabels', () => ({
  useRegionLabels: () => ({
    labelFor: (doc: { regionId?: string }) =>
      mockLabels.multiRegion ? (doc.regionId === 'tirol' ? 'Tirol' : 'Vorarlberg') : null,
  }),
}));

const ANON = {
  id: 's1',
  role: 'participant',
  answers: ['community'],
  text: 'Hier habe ich meine Leute gefunden.',
  displayMode: 'anonymous',
  regionId: 'vorarlberg',
};
const NAMED = {
  id: 's2',
  role: 'organizer',
  answers: ['bookings'],
  text: '',
  displayMode: 'firstName',
  firstName: 'Julia',
  regionId: 'vorarlberg',
};

describe('StoryTicker', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    mockStories.items = [];
    mockStories.regionIds = [];
    mockLabels.multiRegion = false;
  });
  afterEach(() => vi.restoreAllMocks());

  it('renders nothing without reports', () => {
    const { container } = render(<StoryTicker regionId="vorarlberg" />);
    expect(container).toBeEmptyDOMElement();
    expect(mockStories.regionIds[0]).toBe('vorarlberg');
  });

  it('runs the sentences: "anonym" without a name, "mit Vorname" with it', () => {
    mockStories.items = [ANON, NAMED];
    render(<StoryTicker regionId="vorarlberg" />);
    const ticker = screen.getByTestId('story-ticker');
    expect(ticker).toHaveTextContent('Tribe verbindet.');
    expect(
      screen.getAllByText('Eine teilnehmende Person: „Hier habe ich meine Leute gefunden.“')
    ).toHaveLength(2); // the loop copy is aria-hidden
    expect(screen.getAllByText('Julia: „Ich habe Buchungen erhalten.“')).not.toHaveLength(0);
    expect(ticker).not.toHaveTextContent('Vorarlberg');
    expect(ticker.querySelector('img')).toBeNull();
  });

  it('shows the region name only with several active regions', () => {
    mockStories.items = [{ ...ANON, regionId: 'tirol' }];
    mockLabels.multiRegion = true;
    render(<StoryTicker regionId="vorarlberg" />);
    expect(screen.getByTestId('story-ticker')).toHaveTextContent(
      'Eine teilnehmende Person (Tirol)'
    );
  });

  it('pauses on tap and by button', () => {
    mockStories.items = [ANON];
    render(<StoryTicker regionId="vorarlberg" />);
    const ticker = screen.getByTestId('story-ticker');
    fireEvent.click(screen.getByTestId('story-ticker-line'));
    expect(ticker).toHaveClass('story-ticker--paused');
    expect(screen.getByRole('button', { name: 'Laufband fortsetzen' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('story-ticker-pause'));
    expect(ticker).not.toHaveClass('story-ticker--paused');
  });

  it('closes until the next visit', () => {
    mockStories.items = [ANON];
    const { unmount } = render(<StoryTicker regionId="vorarlberg" />);
    fireEvent.click(screen.getByRole('button', { name: 'Laufband schließen' }));
    expect(screen.queryByTestId('story-ticker')).toBeNull();
    expect(window.sessionStorage.getItem(STORY_TICKER_CLOSED_KEY)).toBe('1');
    unmount();
    render(<StoryTicker regionId="vorarlberg" />);
    expect(screen.queryByTestId('story-ticker')).toBeNull();
  });

  it('changes sentences instead of scrolling with reduced motion', () => {
    vi.useFakeTimers();
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q })) as never;
    mockStories.items = [ANON, NAMED];
    render(<StoryTicker regionId="vorarlberg" />);
    const ticker = screen.getByTestId('story-ticker');
    expect(ticker.querySelector('.story-ticker-track')).toBeNull();
    const first = ticker.querySelector('.story-ticker-single')?.textContent;
    act(() => vi.advanceTimersByTime(7000));
    expect(ticker.querySelector('.story-ticker-single')?.textContent).not.toBe(first);
    vi.useRealTimers();
    window.matchMedia = original;
  });
});
