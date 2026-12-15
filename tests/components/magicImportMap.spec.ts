import { describe, expect, it } from 'vitest';
import {
  MAGIC_HINTS,
  buildDescriptionHtml,
  cleanDescriptionText,
  cleanTitle,
  descriptionTextToHtml,
  firstMarkedStep,
  magicFieldState,
  mapMagicImport,
  pickCategory,
  resolveDate,
  resolveNearestDate,
  todayInVienna,
} from '../../src/utils/magicImportMap.js';
import { confidentPlace } from '../../src/utils/placeDistrict.js';
import { mapCategory, matchCategory } from '../../src/utils/categoryMapping.js';
import { mapCategory as ingestMapCategory } from '../../src/utils/eventImportIngest.js';

const TODAY = '2026-12-09';
const CATEGORIES = ['Yoga', 'Meditation', 'Tanz', 'Soundhealing', 'Sonstiges'];

const EMPTY_FORM = {
  title: '',
  date: '',
  time: '',
  endTime: '',
  endDate: '',
  place: '',
  contribution: 'free',
  fee: '',
  feeMax: '',
  priceCurrency: 'EUR',
  feeNote: '',
  firstSessionFree: false,
  description: '',
  link: '',
  recurrence: 'none',
  recurrenceEndDate: '',
  customDates: [],
  customTimes: {},
  exceptionDates: [],
  category: '',
  bezirk: '',
  city: '',
  placeRegionId: '',
  cityPicked: false,
  isOnline: false,
  organizer: { name: 'Profil Name', email: 'konto@example.at' },
  kontakt: 'konto@example.at',
  kontaktMessenger: [],
  registration: '',
};

type Fields = Record<string, unknown>;
const sure = (values: Fields) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { value: v, confidence: 'high' }]));

const DORNBIRN = { city: 'Dornbirn', bezirk: 'Dornbirn', regionId: 'vorarlberg' };

function run(values: Fields, options: Record<string, unknown> = {}) {
  return mapMagicImport({
    formData: EMPTY_FORM,
    fields: sure(values),
    today: TODAY,
    categories: CATEGORIES,
    resolvePlace: (city: string) => (city === 'Dornbirn' ? DORNBIRN : null),
    ...options,
  });
}

describe('dates', () => {
  it('"Sa, 14.3., 19 Uhr" (no year) -> the next 14 March, with year', () => {
    const { patch, hints } = run({ date: '--03-14', time: '19:00' });
    expect(patch.date).toBe('2027-03-14');
    expect(patch.time).toBe('19:00');
    expect(hints.date).toBeUndefined();
  });

  it('a date without year later this year stays in this year; 29 Feb finds a leap year', () => {
    expect(resolveDate('--12-20', TODAY)).toBe('2026-12-20');
    expect(resolveDate('--12-09', TODAY)).toBe('2026-12-09');
    expect(resolveDate('--02-29', TODAY)).toBe('2028-02-29');
    expect(resolveDate('2027-01-05', TODAY)).toBe('2027-01-05');
    expect(resolveDate('14.3.', TODAY)).toBeNull();
  });

  it('a past date is taken but marked', () => {
    const { patch, hints } = run({ date: '2026-11-01' });
    expect(patch.date).toBe('2026-11-01');
    expect(hints.date).toBe(MAGIC_HINTS.pastDate);
  });

  it('todayInVienna uses the Vienna calendar day', () => {
    expect(todayInVienna(new Date('2026-12-09T23:30:00Z'))).toBe('2026-12-10');
  });

  it('end date only for multi-day events after the start; end time after the start time', () => {
    expect(run({ date: '2027-05-01', endDate: '2027-05-03' }).patch.endDate).toBe('2027-05-03');
    expect(run({ date: '2027-05-01', endDate: '2027-04-03' }).patch.endDate).toBeUndefined();
    expect(run({ time: '19:00', endTime: '21:00' }).patch.endTime).toBe('21:00');
    expect(run({ time: '19:00', endTime: '18:00' }).patch.endTime).toBeUndefined();
  });
});

describe('recurrence', () => {
  it('"Jeden Montag 17:30–18:45 bis 20.12." -> weekly, times, until 20 December', () => {
    const { patch, marks } = run({
      date: '2026-12-14',
      time: '17:30',
      endTime: '18:45',
      recurrence: 'weekly',
      recurrenceEndDate: '--12-20',
    });
    expect(patch).toMatchObject({
      recurrence: 'weekly',
      time: '17:30',
      endTime: '18:45',
      recurrenceEndDate: '2026-12-20',
    });
    expect(marks.recurrenceEndDate).toEqual({ kind: 'filled', value: '2026-12-20' });
  });

  it('caps "Wiederholung bis" at 180 days and says so', () => {
    const { patch, hints } = run({
      date: '2027-01-04',
      recurrence: 'biweekly',
      recurrenceEndDate: '2027-12-31',
    });
    expect(patch.recurrenceEndDate).toBe('2027-07-03');
    expect(hints.recurrenceEndDate).toBe(MAGIC_HINTS.recurrenceCapped);
  });

  it('no end in the source: "Wiederholung bis" stays empty and is marked missing', () => {
    const { patch, marks } = run({ date: '2027-01-04', recurrence: 'monthlyWeekday' });
    expect(patch.recurrence).toBe('monthlyWeekday');
    expect(patch.recurrenceEndDate).toBeUndefined();
    expect(marks.recurrenceEndDate).toEqual({ kind: 'missing' });
  });

  it('single dates "7.12., 14.12., 11.1." -> Benutzerdefinierte Termine', () => {
    const { patch } = run({
      recurrence: 'custom',
      customDates: ['--12-14', '--01-11', '--12-07'],
    });
    // 7 December has just passed and is left out; 11 January is next year.
    expect(patch.date).toBe('2026-12-14');
    expect(patch.recurrence).toBe('custom');
    expect(patch.customDates).toEqual(['2027-01-11']);
    expect(resolveNearestDate('--12-07', TODAY)).toBe('2026-12-07');
    expect(resolveNearestDate('--01-11', TODAY)).toBe('2027-01-11');
    const later = run({
      date: '2026-12-14',
      recurrence: 'custom',
      customDates: ['--12-14', '--12-21', '--01-11'],
    }).patch;
    expect(later.customDates).toEqual(['2026-12-21', '2027-01-11']);
  });
});

describe('price', () => {
  it('"15–25 €, erste Stunde gratis" -> Gebühr, Betrag, Betrag bis, checkbox', () => {
    const { patch } = run({ priceType: 'fee', price: 15, priceMax: 25, firstUnitFree: true });
    expect(patch).toMatchObject({
      contribution: 'fee',
      fee: '15.00',
      feeMax: '25.00',
      firstSessionFree: true,
    });
  });

  it('free / donation / fee with unit and CHF; nothing found -> nothing chosen', () => {
    expect(run({ priceType: 'free' }).patch.contribution).toBe('free');
    expect(run({ priceType: 'donation' }).patch.contribution).toBe('donation');
    expect(run({ price: 35, priceUnit: '10er-Block', currency: 'CHF' }).patch).toMatchObject({
      contribution: 'fee',
      fee: '35.00',
      feeNote: '10er-Block',
      priceCurrency: 'CHF',
    });
    // The unit field takes 21 characters.
    expect(run({ price: 35, priceUnit: 'pro Person und Abend' }).patch.feeNote).toBe(
      'pro Person und Abend'
    );
    expect(
      run({ price: 35, priceUnit: 'pro Person und ganzen Abend' }).patch.feeNote
    ).toBeUndefined();
    // Nothing found: "Kostenlos" stays preselected and is only marked.
    const none = run({ title: 'Kakao' });
    expect(none.patch.contribution).toBeUndefined();
    expect(none.patch.firstSessionFree).toBeUndefined();
    expect(none.marks.contribution).toEqual({ kind: 'missing' });
  });

  it('"Einheit gratis" only together with a fee', () => {
    expect(run({ priceType: 'free', firstUnitFree: true }).patch.firstSessionFree).toBeUndefined();
  });
});

describe('never overwrite', () => {
  it('Veranstalter and Kontakt: only a suggestion; the organizer e-mail is never touched', () => {
    const { patch, suggestions, marks } = run({
      organizer: 'Le Studio Dornbirn',
      contact: '+43 660 1234567',
    });
    expect(patch.organizer).toBeUndefined();
    expect(patch.kontakt).toBeUndefined();
    expect(suggestions['organizer.name']).toEqual({
      label: 'Le Studio Dornbirn',
      patch: { organizer: { name: 'Le Studio Dornbirn', email: 'konto@example.at' } },
    });
    expect(suggestions.kontakt).toEqual({
      label: '+43 660 1234567',
      patch: { kontakt: '+43 660 1234567' },
    });
    expect(marks['organizer.name']).toBeUndefined();
  });

  it('an empty Veranstalter / Kontakt is filled (the e-mail stays as it is)', () => {
    const { patch } = run(
      { organizer: 'Le Studio', contact: 'info@le-studio.at' },
      {
        formData: {
          ...EMPTY_FORM,
          organizer: { name: '', email: 'konto@example.at' },
          kontakt: '',
        },
      }
    );
    expect(patch.organizer).toEqual({ name: 'Le Studio', email: 'konto@example.at' });
    expect(patch.kontakt).toBe('info@le-studio.at');
  });

  it('no suggestion when the found value is what is there already', () => {
    const { suggestions } = run({ organizer: 'profil name', contact: 'KONTO@example.at' });
    expect(suggestions).toEqual({});
  });

  it('Social-Media consent and Instagram names are never set; names only come back as a list', () => {
    const result = run({ instagramHandles: ['@le.studio'], title: 'Kakao' });
    expect(result.instagramHandles).toEqual(['@le.studio']);
    expect(JSON.stringify(result.patch)).not.toMatch(/instagram/i);
  });

  it('filled fields (incl. the remembered place) are kept; a different place is suggested', () => {
    const formData = {
      ...EMPTY_FORM,
      title: 'Mein Titel',
      registration: 'anmeldung@me.at',
      city: 'Bregenz',
      bezirk: 'Bregenz',
      cityPicked: true,
      place: 'Seestudio',
      category: 'Yoga',
      contribution: 'fee',
      fee: '20',
    };
    const { patch, suggestions } = run(
      {
        title: 'Anderer Titel',
        registration: 'https://tickets.at',
        city: 'Dornbirn',
        address: 'Le Studio, Steinebach 7',
        category: 'Meditation',
        priceType: 'free',
      },
      { formData }
    );
    expect(patch).toEqual({});
    expect(suggestions.city).toEqual({
      label: 'Dornbirn',
      patch: {
        city: 'Dornbirn',
        bezirk: 'Dornbirn',
        placeRegionId: 'vorarlberg',
        cityPicked: true,
        isOnline: false,
      },
    });
    expect(suggestions.place?.label).toBe('Le Studio, Steinebach 7');
  });

  it('a second import may replace what the first one filled in, unless it was edited', () => {
    const first = run({ title: 'Erster Titel', link: 'https://a.at' });
    const formData = { ...EMPTY_FORM, ...first.patch, link: 'https://von-hand.at' };
    const second = mapMagicImport({
      formData,
      fields: sure({ title: 'Zweiter Titel', link: 'https://b.at' }),
      today: TODAY,
      previousMarks: first.marks,
    });
    expect(second.patch.title).toBe('Zweiter Titel');
    expect(second.patch.link).toBeUndefined();
  });

  it('unsure values ("low") are not used', () => {
    const { patch, filledCount } = mapMagicImport({
      formData: EMPTY_FORM,
      fields: { title: { value: 'Vielleicht', confidence: 'low' } },
      today: TODAY,
    });
    expect(patch).toEqual({});
    expect(filledCount).toBe(0);
  });
});

describe('place, online, category', () => {
  it('Ort only when the place list is sure; otherwise empty and marked missing', () => {
    const sureCity = run({ city: 'Dornbirn', address: 'Le Studio, Steinebach 7' });
    expect(sureCity.patch).toMatchObject({
      city: 'Dornbirn',
      bezirk: 'Dornbirn',
      placeRegionId: 'vorarlberg',
      cityPicked: true,
      place: 'Le Studio, Steinebach 7',
    });
    const unsure = run({ city: 'Neustadt' });
    expect(unsure.patch.city).toBeUndefined();
    expect(unsure.marks.city).toEqual({ kind: 'missing' });
  });

  it('confidentPlace: a Vorarlberg Gemeinde, never a guess', () => {
    expect(confidentPlace(null, [], 'dornbirn')).toMatchObject({
      city: 'Dornbirn',
      bezirk: 'Dornbirn',
    });
    expect(confidentPlace(null, [], 'Atlantis')).toBeNull();
    expect(confidentPlace(null, [], '')).toBeNull();
  });

  it('online event only when allowed: Ort and Adresse stay empty and are not required', () => {
    const online = run({ isOnline: true, city: 'Dornbirn' });
    expect(online.patch).toMatchObject({ isOnline: true, city: '', place: '' });
    expect(online.marks.city).toBeUndefined();
    const notOffered = run({ isOnline: true }, { onlineAllowed: false });
    expect(notOffered.patch.isOnline).toBeUndefined();
  });

  it('category: existing ones only (via mapCategory keywords), unsure -> empty and missing', () => {
    expect(run({ category: 'yoga' }).patch.category).toBe('Yoga');
    expect(run({ category: 'Klangreise' }).patch.category).toBe('Soundhealing');
    expect(run({ category: 'Workshop', title: 'Achtsamkeit am Abend' }).patch.category).toBe(
      'Meditation'
    );
    const unsure = run({ category: 'Vortrag' });
    expect(unsure.patch.category).toBeUndefined();
    expect(unsure.marks.category).toEqual({ kind: 'missing' });
    // A keyword category that is not in the wizard's list is not used either.
    expect(pickCategory('Coaching', '', CATEGORIES)).toBe('');
  });

  it('matchCategory never falls back; mapCategory still does (ingest unchanged)', () => {
    expect(matchCategory('Vortrag')).toBeNull();
    expect(mapCategory('Vortrag')).toBe('Sonstiges');
    expect(ingestMapCategory).toBe(mapCategory);
  });
});

describe('title and description', () => {
  it('title without emojis and hashtags, cut at a word', () => {
    expect(cleanTitle('✨ Kakao-Zeremonie 🌕 #cacao #vorarlberg')).toEqual({
      title: 'Kakao-Zeremonie',
      shortened: false,
    });
    const long = cleanTitle('Ein sehr langer Titel für eine Veranstaltung mit vielen Worten drin');
    expect(long.shortened).toBe(true);
    expect(long.title.length).toBeLessThanOrEqual(50);
    expect(long.title.endsWith(' ')).toBe(false);
  });

  it('description: hashtag blocks, trailing hashtags and "Link in Bio" go, the text stays', () => {
    const { text } = cleanDescriptionText(
      'Komm vorbei! #yoga #dornbirn\nWir üben #achtsamkeit gemeinsam.\n\nAnmeldung: Link in Bio\n\n#yoga #vorarlberg #love'
    );
    expect(text).toBe('Komm vorbei!\nWir üben achtsamkeit gemeinsam.');
  });

  it('English text stays English (nothing translated or rewritten)', () => {
    const source =
      'Join us for an evening of cacao and sound.\n\n- bring a blanket\n- arrive early';
    expect(buildDescriptionHtml(source)).toBe(
      '<p>Join us for an evening of cacao and sound.</p><ul><li>bring a blanket</li><li>arrive early</li></ul>'
    );
    const { patch } = run({ description: source });
    expect(patch.description).toContain('Join us for an evening of cacao and sound.');
    expect(patch.description).toContain('<li>bring a blanket</li>');
  });

  it('paragraphs, lists, bold and links become editor HTML; markup from the source is escaped', () => {
    expect(
      buildDescriptionHtml('**Wann:** Freitag\nWo: Dornbirn\n\n1. eins\n2. zwei\n\nhttps://x.at/a.')
    ).toBe(
      '<p><strong>Wann:</strong> Freitag<br>Wo: Dornbirn</p><ol><li>eins</li><li>zwei</li></ol>' +
        '<p><a href="https://x.at/a" target="_blank" rel="noopener noreferrer">https://x.at/a</a>.</p>'
    );
    const html = descriptionTextToHtml('<script>alert(1)</script><img src=x onerror=alert(1)>');
    expect(html).not.toMatch(/<script|<img|<[^>]*onerror/);
    expect(html).toContain('&lt;script&gt;');
  });

  it('at most 5000 characters, cut at a paragraph and marked', () => {
    const para = 'Satz eins ist hier. '.repeat(40).trim();
    const long = Array.from({ length: 10 }, () => para).join('\n\n');
    const { text, truncated } = cleanDescriptionText(long);
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(5000);
    expect(text.endsWith('…')).toBe(true);
    expect(run({ description: long }).hints.description).toBe(MAGIC_HINTS.descriptionShortened);
  });
});

describe('markings', () => {
  it('missing required fields are marked; the first marked step decides where the wizard goes', () => {
    const { patch, marks } = run({ registration: 'https://tickets.at', date: '2027-01-10' });
    expect(marks.title).toEqual({ kind: 'missing' });
    expect(marks.time).toEqual({ kind: 'missing' });
    expect(marks['organizer.name']).toBeUndefined();
    const form = { ...EMPTY_FORM, ...patch };
    expect(firstMarkedStep(marks, form)).toBe(1);
    const onlyDetails = run({ date: '2027-01-10', time: '19:00' });
    const detailsForm = {
      ...EMPTY_FORM,
      ...onlyDetails.patch,
      title: 'Von Hand',
      description: '<p>Von Hand</p>',
    };
    expect(firstMarkedStep(onlyDetails.marks, detailsForm)).toBe(3);
  });

  it('a filled mark disappears once the person changes the value; a missing one once filled', () => {
    const { patch, marks } = run({ title: 'Kakao' });
    const form = { ...EMPTY_FORM, ...patch };
    expect(magicFieldState(marks, form, 'title')).toBe('filled');
    expect(magicFieldState(marks, { ...form, title: 'Kakao!' }, 'title')).toBeNull();
    expect(magicFieldState(marks, form, 'date')).toBe('missing');
    expect(magicFieldState(marks, { ...form, date: '2027-01-01' }, 'date')).toBeNull();
    expect(magicFieldState(marks, form, 'link')).toBeNull();
  });

  describe('remembered answers of the last event', () => {
    const form = {
      ...EMPTY_FORM,
      category: 'Sonstiges',
      city: 'Bludenz',
      bezirk: 'Bludenz',
      registration: 'alt@example.at',
    };
    const remembered = { category: 'Sonstiges', city: 'Bludenz', registration: 'alt@example.at' };
    const run = (fields: Fields, formData = form) =>
      mapMagicImport({
        formData,
        fields,
        today: TODAY,
        categories: CATEGORIES,
        remembered,
        resolvePlace: () => ({ city: 'Altach', bezirk: 'Feldkirch', regionId: 'vorarlberg' }),
      });

    it('a sure category and a place with a matching postcode replace them', () => {
      const { patch } = run({
        ...sure({
          category: 'Yoga',
          address: 'Schweizerstraße 33, 6844 Altach',
          city: [['Altach']],
        }),
      });
      expect(patch.category).toBe('Yoga');
      expect(patch.city).toBe('Altach');
    });

    it('what the person changed stays', () => {
      const { patch } = run(sure({ category: 'Yoga' }), { ...form, category: 'Tanz' });
      expect(patch.category).toBeUndefined();
    });

    it('a weak category guess becomes a suggestion', () => {
      const { patch, suggestions } = run({ category: { value: 'Yoga', confidence: 'low' } });
      expect(patch.category).toBeUndefined();
      expect(suggestions.category?.label).toBe('Yoga');
    });

    it('a price of 0 is "Kostenlos", a window of more than 6 h is hinted', () => {
      const { patch, hints } = run(
        sure({ priceType: 'fee', price: 0, time: '12:00', endTime: '19:00' })
      );
      expect(patch.contribution).toBe('free');
      expect(hints.endTime).toBe(MAGIC_HINTS.longWindow);
    });
  });
});
