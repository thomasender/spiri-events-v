import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import ScrollToTop, { RESTORE_TIMEOUT_MS } from '../../src/components/ScrollToTop';

function NavigationHarness() {
  const navigate = useNavigate();
  return (
    <div>
      <button type="button" onClick={() => navigate('/about')}>
        go-about
      </button>
      <button type="button" onClick={() => navigate('/event/foo#event-messages')}>
        go-event-hash
      </button>
    </div>
  );
}

function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      go-back
    </button>
  );
}

function renderAt(initialPath) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<NavigationHarness />} />
        <Route path="/about" element={<BackButton />} />
        <Route path="/event/foo" element={<div id="event-messages">event</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('ScrollToTop', () => {
  let scrollSpy;

  beforeEach(() => {
    scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    scrollSpy.mockRestore();
  });

  it('scrolls to the top on initial mount', () => {
    renderAt('/');
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
  });

  it('scrolls to the top when the pathname changes', () => {
    const { getByText } = renderAt('/');
    scrollSpy.mockClear();
    act(() => {
      getByText('go-about').click();
    });
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
  });

  it('does not scroll to the top when only a hash changes on the same pathname', () => {
    const { getByText } = renderAt('/');
    scrollSpy.mockClear();
    act(() => {
      getByText('go-event-hash').click();
    });
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  describe('back navigation restores the previous position', () => {
    let scrollY;
    let maxScroll;

    function scrollUserTo(y) {
      scrollY = y;
      window.dispatchEvent(new Event('scroll'));
    }

    beforeEach(() => {
      vi.useFakeTimers();
      window.sessionStorage.clear();
      scrollY = 0;
      maxScroll = 5000;
      vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
      // Like a real browser: the offset is clamped to what the page height allows.
      scrollSpy.mockImplementation((opts) => {
        scrollY = Math.min(opts.top, maxScroll);
      });
    });

    afterEach(() => {
      vi.useRealTimers();
      window.sessionStorage.clear();
    });

    function openEventAndGoBack(getByText) {
      scrollUserTo(1200);
      act(() => getByText('go-about').click());
      expect(scrollY).toBe(0);
      act(() => getByText('go-back').click());
    }

    it('returns to where the user was before opening another page', () => {
      const { getByText } = renderAt('/');
      openEventAndGoBack(getByText);
      expect(scrollSpy).toHaveBeenLastCalledWith({ top: 1200, left: 0, behavior: 'auto' });
      expect(scrollY).toBe(1200);
    });

    it('keeps trying while the list is still loading and the page is too short', () => {
      const { getByText } = renderAt('/');
      scrollUserTo(1200);
      act(() => getByText('go-about').click());
      maxScroll = 300; // events not rendered yet
      act(() => getByText('go-back').click());
      expect(scrollY).toBe(300);
      maxScroll = 5000; // events arrived
      act(() => vi.advanceTimersByTime(100));
      expect(scrollY).toBe(1200);
    });

    it('gives up when the user starts scrolling or after the timeout', () => {
      const { getByText } = renderAt('/');
      scrollUserTo(1200);
      act(() => getByText('go-about').click());
      maxScroll = 300;
      act(() => getByText('go-back').click());
      window.dispatchEvent(new Event('touchstart'));
      scrollSpy.mockClear();
      act(() => vi.advanceTimersByTime(RESTORE_TIMEOUT_MS + 1000));
      expect(scrollSpy).not.toHaveBeenCalled();
    });

    it('jumps instantly even though the page scrolls smoothly (WebKit never finished the animation)', () => {
      const root = document.documentElement;
      root.style.scrollBehavior = 'smooth';
      const behaviourAtCall: string[] = [];
      scrollSpy.mockImplementation((opts) => {
        behaviourAtCall.push(root.style.scrollBehavior);
        scrollY = Math.min(opts.top, maxScroll);
      });
      const { getByText } = renderAt('/');
      openEventAndGoBack(getByText);
      expect(scrollY).toBe(1200);
      expect(behaviourAtCall.length).toBeGreaterThan(0);
      expect(behaviourAtCall.every((b) => b === 'auto')).toBe(true);
      expect(root.style.scrollBehavior).toBe('smooth');
      root.style.scrollBehavior = '';
    });

    it('still starts new pages at the top', () => {
      const { getByText } = renderAt('/');
      scrollUserTo(1200);
      act(() => getByText('go-about').click());
      expect(scrollSpy).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'auto' });
    });
  });
});
