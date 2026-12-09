import { describe, expect, it } from 'vitest';
import {
  ONBOARDING_SEEN_KEY,
  applyButtonLabel,
  isWelcomeHost,
  moreButtonLabel,
  readOnboardingSeen,
  selectedChipNeedsDarkText,
  shouldShowWelcome,
  splitCategories,
  welcomePlaceFilter,
  whiteContrast,
  writeOnboardingSeen,
} from '../../src/utils/welcomeDialog';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

const throwing = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('welcome pop-up: where it shows', () => {
  it('is a deintribe thing only, any top-level domain, www and case tolerant', () => {
    expect(isWelcomeHost('deintribe.at')).toBe(true);
    expect(isWelcomeHost('www.deintribe.at')).toBe(true);
    expect(isWelcomeHost('DeinTribe.DE')).toBe(true);
    expect(isWelcomeHost('deintribe.ch.')).toBe(true);
    expect(isWelcomeHost('www.thetribe.at')).toBe(false);
    expect(isWelcomeHost('thetribe.at')).toBe(false);
    expect(isWelcomeHost('localhost')).toBe(false);
    expect(isWelcomeHost('deintribe.at.evil.com')).toBe(false);
    expect(isWelcomeHost('notdeintribe.at')).toBe(false);
    expect(isWelcomeHost(undefined)).toBe(false);
  });

  it('first visit on the calendar page `/` only', () => {
    const fresh = memoryStorage();
    expect(shouldShowWelcome('deintribe.at', '/', fresh)).toBe(true);
    expect(shouldShowWelcome('deintribe.at', '/impressum', fresh)).toBe(false);
    expect(shouldShowWelcome('deintribe.at', '/datenschutz', fresh)).toBe(false);
    expect(shouldShowWelcome('deintribe.at', '/event/yoga-abend', fresh)).toBe(false);
    expect(shouldShowWelcome('deintribe.at', '/tirol', fresh)).toBe(false);
    expect(shouldShowWelcome('www.thetribe.at', '/', fresh)).toBe(false);
    const seen = memoryStorage({ [ONBOARDING_SEEN_KEY]: '1' });
    expect(shouldShowWelcome('deintribe.at', '/', seen)).toBe(false);
  });

  it('remembers it was seen', () => {
    const store = memoryStorage();
    expect(readOnboardingSeen(store)).toBe(false);
    writeOnboardingSeen(store);
    expect(store.data.get(ONBOARDING_SEEN_KEY)).toBe('1');
    expect(readOnboardingSeen(store)).toBe(true);
  });

  it('blocked or missing storage: never throws and does not nag on every visit', () => {
    expect(() => writeOnboardingSeen(throwing)).not.toThrow();
    expect(readOnboardingSeen(throwing)).toBe(true);
    expect(readOnboardingSeen(null)).toBe(true);
    expect(shouldShowWelcome('deintribe.at', '/', throwing)).toBe(false);
  });
});

describe('welcome pop-up: texts and split', () => {
  it('main button counts the categories', () => {
    expect(applyButtonLabel(0)).toBe('Events anzeigen');
    expect(applyButtonLabel(1)).toBe('Events anzeigen · 1 Kategorie');
    expect(applyButtonLabel(3)).toBe('Events anzeigen · 3 Kategorien');
  });

  it('"X weitere" shows how many are picked behind it, "weniger" when open', () => {
    expect(moreButtonLabel(12, 0, false)).toBe('12 weitere');
    expect(moreButtonLabel(12, 2, false)).toBe('12 weitere · 2 gewählt');
    expect(moreButtonLabel(12, 2, true)).toBe('weniger');
  });

  it('first six categories in the sentence, the rest behind the button', () => {
    const all = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    expect(splitCategories(all)).toEqual({
      featured: ['A', 'B', 'C', 'D', 'E', 'F'],
      rest: ['G', 'H'],
    });
    expect(splitCategories(['A', 'B'])).toEqual({ featured: ['A', 'B'], rest: [] });
    expect(splitCategories(undefined)).toEqual({ featured: [], rest: [] });
  });

  it('selected light colours get dark text (white below 4.5:1)', () => {
    expect(whiteContrast('#000000')).toBeCloseTo(21, 0);
    expect(whiteContrast('#ffffff')).toBeCloseTo(1, 5);
    expect(selectedChipNeedsDarkText('#e5a72e')).toBe(true);
    expect(selectedChipNeedsDarkText('#6b568b')).toBe(false);
    expect(selectedChipNeedsDarkText('#fff')).toBe(true);
    expect(selectedChipNeedsDarkText('not a colour')).toBe(false);
  });
});

describe('welcome pop-up: the place as filter', () => {
  const dornbirn = {
    label: 'Lustenau',
    lat: 47.43,
    lon: 9.66,
    regionId: 'vorarlberg',
    bezirk: 'Dornbirn',
    source: 'search',
  };
  const vbg = {
    regionId: 'vorarlberg',
    regionBezirke: ['Bregenz', 'Dornbirn', 'Feldkirch', 'Bludenz'],
  };

  it('no place: leaves the filter alone', () => {
    expect(welcomePlaceFilter(null, { ...vbg, activeCount: 1 })).toEqual({
      orte: null,
      selection: null,
    });
  });

  it('one active region: the Bezirk becomes the Ort filter, no radius', () => {
    expect(welcomePlaceFilter(dornbirn, { ...vbg, activeCount: 1 })).toEqual({
      orte: ['Dornbirn'],
      selection: null,
    });
  });

  it('one active region: a place elsewhere sets nothing', () => {
    const wien = { ...dornbirn, label: 'Wien', regionId: 'wien', bezirk: 'Wien' };
    expect(welcomePlaceFilter(wien, { ...vbg, activeCount: 1 })).toEqual({
      orte: null,
      selection: null,
    });
  });

  it('two or more active regions: Bezirk plus "Wo bist du?" with 25 km', () => {
    const { orte, selection } = welcomePlaceFilter(dornbirn, { ...vbg, activeCount: 2 });
    expect(orte).toEqual(['Dornbirn']);
    expect(selection).toEqual({
      label: 'Lustenau',
      lat: 47.43,
      lon: 9.66,
      radiusKm: 25,
      regionId: 'vorarlberg',
      source: 'search',
    });
  });
});
