import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WelcomeDialog from '../../src/components/WelcomeDialog';

vi.mock('../../src/hooks/useRegion', () => ({
  useRegion: () => ({ allRegions: [] }),
}));
vi.mock('../../src/hooks/usePlaceIndexOnDemand', () => ({
  usePlaceIndexOnDemand: () => ({ index: null, failed: false, request: () => {} }),
}));
vi.mock('../../src/lib/placeData', () => ({
  buildRegionEntries: () => [],
  loadPlaceIndex: async () => ({ places: [] }),
  loadGeoShapes: async () => ({ admin: [] }),
}));
const located = vi.hoisted(() => ({
  value: { place: { name: 'Dornbirn', lat: 47.41, lon: 9.74 }, regionId: 'vorarlberg' } as unknown,
}));
vi.mock('../../src/utils/geoRegion', () => ({
  locatePosition: () => located.value,
}));
vi.mock('../../src/utils/placeDistrict', () => ({
  assignmentForEntry: () => ({ regionId: 'vorarlberg', bezirk: 'Dornbirn' }),
}));
vi.mock('../../src/components/PlaceSearch', () => ({
  default: ({
    onChoose,
    label,
    placeholder,
  }: {
    onChoose: (e: unknown) => void;
    label: string;
    placeholder?: string;
  }) => (
    <div>
      <label>
        {label}
        <input role="combobox" placeholder={placeholder} />
      </label>
      <button onClick={() => onChoose({ kind: 'place', name: 'Lustenau', lat: 47.43, lon: 9.66 })}>
        pick place
      </button>
    </div>
  ),
}));

const CATEGORIES = [
  'Yoga',
  'Breathwork',
  'Meditation',
  'Tanz',
  'Singen',
  'Soundhealing',
  'Kakao',
  'Retreat',
];
const COLORS = new Map(CATEGORIES.map((c) => [c, c === 'Yoga' ? '#e5a72e' : '#6b568b']));

type Success = (p: { coords: { latitude: number; longitude: number } }) => void;
type Failure = (e: { code: number }) => void;
const getCurrentPosition = vi.fn();

function setup(props: Record<string, unknown> = {}) {
  const handlers = { onApply: vi.fn(), onShowAll: vi.fn(), onClose: vi.fn() };
  const utils = render(
    <MemoryRouter>
      <button>vorher</button>
      <WelcomeDialog
        open
        categories={CATEGORIES}
        colorByName={COLORS}
        initialCategories={[]}
        {...handlers}
        {...props}
      />
    </MemoryRouter>
  );
  return { ...handlers, ...utils };
}

function bubble(name: string) {
  return document.querySelector(`.welcome-chip[data-category="${name}"]`) as HTMLElement;
}

beforeEach(() => {
  getCurrentPosition.mockReset();
  Object.defineProperty(window.navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
});
afterEach(() => {
  document.body.style.overflow = '';
  vi.unstubAllEnvs();
});

describe('WelcomeDialog', () => {
  it('is a labelled modal dialog that locks the page scroll', () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Finde Events. Finde Menschen.' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.activeElement).toBe(dialog);
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/impressum');
    expect(screen.getByRole('link', { name: 'Datenschutzerklärung' })).toHaveAttribute(
      'href',
      '/datenschutz'
    );
  });

  it('the place field shows an example place of the domain (.at, .de, .ch)', () => {
    for (const [host, example] of [
      ['deintribe.at', 'Dornbirn'],
      ['deintribe.de', 'Berlin'],
      ['deintribe.ch', 'Zürich'],
    ]) {
      vi.stubEnv('VITE_WELCOME_HOST', host);
      const { unmount } = setup();
      expect(screen.getByRole('combobox')).toHaveAttribute(
        'placeholder',
        `Ort eingeben, z. B. ${example}`
      );
      unmount();
    }
  });

  it('six bubbles in the sentence toggle with aria-pressed; the main button counts them', () => {
    const { onApply } = setup();
    const visible = Array.from(document.querySelectorAll('.welcome-dialog-sentence .welcome-chip'));
    expect(visible.map((b) => b.getAttribute('data-category'))).toEqual(CATEGORIES.slice(0, 6));
    expect(bubble('Yoga')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(bubble('Yoga'));
    fireEvent.click(bubble('Tanz'));
    expect(bubble('Yoga')).toHaveAttribute('aria-pressed', 'true');
    // Yoga's light colour keeps dark text when selected, the violet one does not.
    expect(bubble('Yoga').className).toContain('welcome-chip--dark-text');
    expect(bubble('Tanz').className).not.toContain('welcome-chip--dark-text');
    expect(screen.getByTestId('welcome-dialog-apply')).toHaveTextContent(
      'Events anzeigen · 2 Kategorien'
    );
    fireEvent.click(bubble('Tanz'));
    expect(screen.getByTestId('welcome-dialog-apply')).toHaveTextContent(
      'Events anzeigen · 1 Kategorie'
    );
    fireEvent.click(screen.getByTestId('welcome-dialog-apply'));
    expect(onApply).toHaveBeenCalledWith({ categories: ['Yoga'], place: null });
  });

  it('"X weitere" opens the rest with aria-expanded / aria-controls, Alle and Keine', () => {
    setup();
    const more = screen.getByTestId('welcome-dialog-more');
    expect(more).toHaveTextContent('2 weitere');
    expect(more).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(more.getAttribute('aria-controls')!)!;
    expect(panel).not.toBeVisible();
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(more).toHaveTextContent('weniger');
    expect(panel).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Alle' }));
    expect(bubble('Kakao')).toHaveAttribute('aria-pressed', 'true');
    expect(bubble('Retreat')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(more);
    expect(more).toHaveTextContent('2 weitere · 2 gewählt');
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('button', { name: 'Keine' }));
    expect(bubble('Kakao')).toHaveAttribute('aria-pressed', 'false');
  });

  it('closes with the X, Escape and a click next to it', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(screen.getByTestId('welcome-dialog-backdrop'));
    // A click inside the dialog does not close it.
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('gives the focus and the page scroll back when it closes', () => {
    const view = (open: boolean) => (
      <MemoryRouter>
        <button>vorher</button>
        <WelcomeDialog
          open={open}
          categories={CATEGORIES}
          colorByName={COLORS}
          onApply={vi.fn()}
          onShowAll={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );
    const { rerender } = render(view(false));
    const before = screen.getByRole('button', { name: 'vorher' });
    before.focus();
    rerender(view(true));
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    rerender(view(false));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(before);
    expect(document.body.style.overflow).toBe('');
  });

  it('"Alle Events ansehen" closes without filter', () => {
    const { onShowAll, onApply } = setup();
    fireEvent.click(bubble('Yoga'));
    fireEvent.click(screen.getByTestId('welcome-dialog-all'));
    expect(onShowAll).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('a picked place goes to onApply with its Bezirk', () => {
    const { onApply } = setup();
    fireEvent.click(screen.getByText('pick place'));
    expect(screen.getByTestId('welcome-dialog-chosen')).toHaveTextContent('Lustenau');
    fireEvent.click(screen.getByTestId('welcome-dialog-apply'));
    expect(onApply).toHaveBeenCalledWith({
      categories: [],
      place: expect.objectContaining({ label: 'Lustenau', bezirk: 'Dornbirn', source: 'search' }),
    });
  });

  it('"In meiner Nähe" asks for the location only on click and snaps it to a place', async () => {
    const { onApply } = setup();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    getCurrentPosition.mockImplementation((ok: Success) =>
      ok({ coords: { latitude: 47.412, longitude: 9.743 } })
    );
    const nearby = screen.getByTestId('welcome-dialog-nearby');
    expect(nearby).toHaveAttribute('aria-pressed', 'false');
    await act(async () => {
      fireEvent.click(nearby);
    });
    await waitFor(() => expect(nearby).toHaveAttribute('aria-pressed', 'true'));
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('welcome-dialog-apply'));
    expect(onApply).toHaveBeenCalledWith({
      categories: [],
      place: expect.objectContaining({ label: 'Dornbirn', source: 'device', bezirk: 'Dornbirn' }),
    });
    // A second click switches it off again.
    fireEvent.click(nearby);
    expect(nearby).toHaveAttribute('aria-pressed', 'false');
  });

  it('a denied location resets the toggle and puts the focus into the place field', async () => {
    setup();
    getCurrentPosition.mockImplementation((_ok: Success, fail: Failure) => fail({ code: 1 }));
    const nearby = screen.getByTestId('welcome-dialog-nearby');
    fireEvent.click(nearby);
    expect(nearby).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('status')).toHaveTextContent(/nicht erlaubt/);
    expect(document.activeElement).toBe(screen.getByRole('combobox'));
  });
});
