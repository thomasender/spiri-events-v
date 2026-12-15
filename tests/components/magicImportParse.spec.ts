import { describe, expect, it } from 'vitest';
import {
  PARSE_HINTS,
  cleanPageTitle,
  fieldsFromPage,
  findDateTokens,
  findInstagramHandles,
  findPrice,
  findRecurrence,
  findTimeTokens,
  isPureFactsLine,
  mergeFields,
  parseEventText,
  resolveDayMonth,
} from '../../src/utils/magicImportParse.js';
import { mapMagicImport } from '../../src/utils/magicImportMap.js';
import { confidentPlace } from '../../src/utils/placeDistrict.js';

type Field = { value: unknown; confidence: string; hint?: string } | undefined;
const v = (f: Field) => (f && f.confidence === 'high' ? f.value : undefined);
const parse = (text: string, today = '2026-12-15') => parseEventText(text, { today }).fields;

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

// The Ort list only knows the Vorarlberg Gemeinden here (findGemeinde); enough for the rules.
const resolvePlace = (name: string) => confidentPlace(null, [], name);

function importText(text: string, today: string, formData = EMPTY_FORM) {
  const { fields } = parseEventText(text, { today });
  return mapMagicImport({
    formData,
    fields,
    today,
    categories: ['Yoga', 'Meditation', 'Tanz', 'Soundhealing', 'Breathwork', 'Sonstiges'],
    resolvePlace,
  });
}

describe('acceptance examples of the ticket', () => {
  it('"Sa, 14.3., 19 Uhr" in a WhatsApp message -> the right date including the year', () => {
    const text = 'Hallo ihr Lieben!\nKakao-Zeremonie mit Anna\nSa, 14.3., 19 Uhr in Dornbirn';
    // From December 2026 the next 14 March is in 2027 ...
    expect(v(parse(text, '2026-12-15').date)).toBe('2027-03-14');
    // ... but that one is a Sunday: the date stays, with a hint to check it.
    expect(parse(text, '2026-12-15').date?.hint).toBe(PARSE_HINTS.weekdayMismatch);
    // In February 2026 it is this year's Saturday, without a hint.
    const feb = parse(text, '2026-02-01');
    expect(v(feb.date)).toBe('2026-03-14');
    expect(feb.date?.hint).toBeUndefined();
    expect(v(feb.time)).toBe('19:00');
    expect(v(feb.title)).toBe('Kakao-Zeremonie mit Anna');
    // The Ort only with a sure hit on the list.
    const result = importText(text, '2026-02-01');
    expect(result.patch).toMatchObject({ date: '2026-03-14', time: '19:00', city: 'Dornbirn' });
  });

  it('"Jeden Montag 17:30–18:45 bis 20.12." -> weekly, times and "Wiederholung bis"', () => {
    const fields = parse('Yin Yoga\nJeden Montag 17:30–18:45 bis 20.12.', '2026-10-01');
    expect(v(fields.recurrence)).toBe('weekly');
    expect(v(fields.date)).toBe('2026-10-05'); // the first Monday from today on
    expect(v(fields.time)).toBe('17:30');
    expect(v(fields.endTime)).toBe('18:45');
    expect(v(fields.recurrenceEndDate)).toBe('2026-12-20');
    const result = importText('Yin Yoga\nJeden Montag 17:30–18:45 bis 20.12.', '2026-10-01');
    expect(result.patch).toMatchObject({
      recurrence: 'weekly',
      date: '2026-10-05',
      time: '17:30',
      endTime: '18:45',
      recurrenceEndDate: '2026-12-20',
      category: 'Yoga',
    });
  });

  it('"Wiederholung bis" is capped at 180 days; not named -> marked as missing', () => {
    const capped = importText('Jeden Montag 18 Uhr Meditation bis 20.12.2027', '2026-10-01');
    expect(capped.patch.recurrenceEndDate).toBe('2027-04-03');
    const missing = importText('Jeden Montag 18 Uhr Meditation', '2026-10-01');
    expect(missing.patch.recurrence).toBe('weekly');
    expect(missing.patch.recurrenceEndDate).toBeUndefined();
    expect(missing.marks.recurrenceEndDate).toEqual({ kind: 'missing' });
  });

  it('"15–25 €, erste Stunde gratis" -> Gebühr, Betrag, Betrag bis, "1. Einheit gratis"', () => {
    const fields = parse('Tanzkurs\nDo 18.3. 19 Uhr\n15–25 €, erste Stunde gratis');
    expect(v(fields.priceType)).toBe('fee');
    expect(v(fields.price)).toBe(15);
    expect(v(fields.priceMax)).toBe(25);
    expect(v(fields.firstUnitFree)).toBe(true);
    const result = importText(
      'Tanzkurs\nDo 18.3. 19 Uhr\n15–25 €, erste Stunde gratis',
      '2026-12-15'
    );
    expect(result.patch).toMatchObject({
      contribution: 'fee',
      fee: '15.00',
      feeMax: '25.00',
      firstSessionFree: true,
    });
  });

  it('an English text stays English in the description', () => {
    const text =
      'Sunday Morning Sound Bath\nJoin us for a deep relaxation with gongs and singing bowls.\nDecember 20, 10:30 am\nFree entry';
    const result = importText(text, '2026-12-15');
    expect(result.patch.description).toContain(
      'Join us for a deep relaxation with gongs and singing bowls.'
    );
    expect(result.patch.description).not.toMatch(/Klang|Entspannung/);
    expect(result.patch).toMatchObject({
      title: 'Sunday Morning Sound Bath',
      date: '2026-12-20',
      time: '10:30',
      contribution: 'free',
      category: 'Soundhealing',
    });
  });

  it('never overwrites Veranstalter, Kontakt or other filled fields: only suggestions', () => {
    const filled = { ...EMPTY_FORM, title: 'Mein Titel', kontakt: '0664 999 99 99' };
    const text =
      'Kakao-Zeremonie\nVeranstalterin: Anna Beispiel\nSa, 14.3., 19 Uhr\nKontakt: anna@example.at';
    const result = importText(text, '2026-02-01', filled);
    expect(result.patch.title).toBeUndefined();
    expect(result.patch.kontakt).toBeUndefined();
    expect(result.patch.organizer).toBeUndefined();
    expect(result.suggestions.kontakt?.label).toBe('anna@example.at');
    expect(result.suggestions['organizer.name']?.label).toBe('Anna Beispiel');
    // The organizer e-mail is never changed, not even by a suggestion.
    expect(result.suggestions['organizer.name']?.patch.organizer.email).toBe('konto@example.at');
    expect(JSON.stringify(result.patch)).not.toContain('konto@example.at');
  });

  it('never sets the Social-Media consent and only offers @names', () => {
    const text =
      'Ecstatic Dance\nFr 19.3. 20 Uhr\nWir freuen uns, wenn ihr teilt! Social Media ok. @tanzraum.dornbirn @anna_beispiel';
    const result = importText(text, '2026-12-15');
    for (const key of ['instagramConsent', 'instagramExtraHandles', 'socialMediaConsent']) {
      expect(result.patch).not.toHaveProperty(key);
    }
    expect(result.instagramHandles).toEqual(['@tanzraum.dornbirn', '@anna_beispiel']);
  });
});

describe('dates', () => {
  it('reads numeric, textual, English and ISO dates; relative words from today', () => {
    const today = '2026-12-15'; // a Tuesday
    const dates = (s: string) =>
      findDateTokens(s, today).map(
        (t: { iso?: string; day?: number; month?: number }) => t.iso ?? `${t.day}.${t.month}`
      );
    expect(dates('am 14.03.2027 und 3. Mai')).toEqual(['14.3', '3.5']);
    expect(dates('March 14, 2027')).toEqual(['14.3']);
    expect(dates('2027-01-09')).toEqual(['9.1']);
    expect(dates('morgen um 19 Uhr')).toEqual(['2026-12-16']);
    expect(dates('nächsten Samstag')).toEqual(['2026-12-19']);
    expect(dates('Guten Morgen ihr Lieben')).toEqual([]);
    // Times and prices are no dates.
    expect(dates('19.30 Uhr, 12.50 €')).toEqual([]);
  });

  it('resolves a day without a year to the next one, a weekday decides between years', () => {
    expect(resolveDayMonth(14, 3, { notBefore: '2026-12-15' })).toEqual({ date: '2027-03-14' });
    expect(resolveDayMonth(15, 12, { notBefore: '2026-12-15' })).toEqual({ date: '2026-12-15' });
    // An old post: last Saturday 5.12. fits the weekday, the next 5.12. does not.
    expect(resolveDayMonth(5, 12, { notBefore: '2026-12-15', weekday: 6 })).toEqual({
      date: '2026-12-05',
      hint: PARSE_HINTS.pastPost,
    });
    expect(resolveDayMonth(31, 2, { notBefore: '2026-12-15' })).toBeNull();
  });

  it('multi-day: "14.–16.3." and "14. bis 16. März" give an end date', () => {
    expect(v(parse('Retreat 14.–16.3.2027').endDate)).toBe('2027-03-16');
    expect(v(parse('Retreat vom 14. bis 16. März').endDate)).toBe('2027-03-16');
    expect(v(parse('Retreat vom 14. bis 16. März').date)).toBe('2027-03-14');
  });

  it('several single dates -> custom dates, a registration deadline is no date', () => {
    const fields = parse('Klangabende\nTermine: 7.1., 14.1., 11.2. jeweils 19 Uhr');
    expect(v(fields.recurrence)).toBe('custom');
    expect(v(fields.date)).toBe('2027-01-07');
    expect(v(fields.customDates)).toEqual(['2027-01-14', '2027-02-11']);
    const deadline = parse('Workshop am 20.2.\nAnmeldung bis 10.2. an anna@example.at');
    expect(v(deadline.date)).toBe('2027-02-20');
    expect(deadline.recurrence).toBeUndefined();
  });
});

describe('recurrence', () => {
  it('knows weekly, every other week, the first Friday of the month and monthly', () => {
    expect(findRecurrence('Jeden Montag')).toMatchObject({ kind: 'weekly', weekday: 1 });
    expect(findRecurrence('immer donnerstags')).toMatchObject({ kind: 'weekly', weekday: 4 });
    expect(findRecurrence('wöchentlich am Mittwoch')).toMatchObject({ kind: 'weekly', weekday: 3 });
    expect(findRecurrence('alle zwei Wochen am Dienstag')).toMatchObject({
      kind: 'biweekly',
      weekday: 2,
    });
    expect(findRecurrence('jeden zweiten Freitag')).toMatchObject({ kind: 'biweekly' });
    expect(findRecurrence('jeden ersten Freitag im Monat')).toMatchObject({
      kind: 'monthlyWeekday',
      weekday: 5,
      nth: 1,
    });
    expect(findRecurrence('einmal im Monat')).toMatchObject({ kind: 'monthly' });
    expect(findRecurrence('Kakao am Samstag')).toBeNull();
  });

  it('"jeden ersten Freitag im Monat" starts on the next first Friday', () => {
    const fields = parse('Frauenkreis\njeden ersten Freitag im Monat, 19:30', '2026-12-15');
    expect(v(fields.recurrence)).toBe('monthlyWeekday');
    expect(v(fields.date)).toBe('2027-01-01');
    expect(v(fields.time)).toBe('19:30');
  });
});

describe('times', () => {
  it('"19 Uhr", "19:30", "19.30 Uhr", "7 pm", spans; "Einlass" is not the start', () => {
    const t = (s: string) => findTimeTokens(s).map((x: { start: string }) => x.start);
    expect(t('19 Uhr')).toEqual(['19:00']);
    expect(t('um 19.30 Uhr')).toEqual(['19:30']);
    expect(t('at 7 pm')).toEqual(['19:00']);
    expect(findTimeTokens('19 bis 21 Uhr')[0]).toMatchObject({ start: '19:00', endTime: '21:00' });
    expect(findTimeTokens('18.30-20.00')[0]).toMatchObject({ start: '18:30', endTime: '20:00' });
    expect(t('15–25 €')).toEqual([]);
    const fields = parse('Konzert 20.2.\nEinlass 18:30, Beginn 19:00');
    expect(v(fields.time)).toBe('19:00');
  });
});

describe('price', () => {
  it('free, donation, fee with unit and currency', () => {
    expect(findPrice('Eintritt frei')).toMatchObject({ type: 'free' });
    expect(findPrice('Kostenlos!')).toMatchObject({ type: 'free' });
    expect(findPrice('Energieausgleich nach Wahl')).toMatchObject({ type: 'donation' });
    expect(findPrice('pay what you can')).toMatchObject({ type: 'donation' });
    expect(findPrice('auf Spendenbasis, Richtwert 20 €')).toMatchObject({ type: 'donation' });
    expect(findPrice('Energieausgleich: 35 €')).toMatchObject({ type: 'fee', price: 35 });
    expect(findPrice('Einzelstunde: 20 €, 10er-Block 180 €')).toMatchObject({
      type: 'fee',
      price: 20,
      unit: 'Einzelstunde',
    });
    expect(findPrice('35,- € pro Abend')).toMatchObject({ price: 35, unit: 'Abend' });
    expect(findPrice('CHF 40.–')).toMatchObject({ price: 40, currency: 'CHF' });
    expect(findPrice('40 Fr.')).toMatchObject({ price: 40, currency: 'CHF' });
    expect(findPrice('Fr. 14.3. Yoga')).toBeNull();
    // "erste Stunde gratis" is not "Kostenlos".
    expect(findPrice('Probestunde gratis')).toEqual({ type: null, firstUnitFree: true });
    expect(findPrice('Nur Liebe')).toBeNull();
  });
});

describe('links, contacts, online', () => {
  it('booking link -> Anmeldung, other link -> Link; phone for the registration', () => {
    const fields = parse(
      'Workshop 20.2. 10 Uhr\nInfos: www.anna-yoga.at\nTickets: https://www.eventbrite.at/e/123'
    );
    expect(v(fields.registration)).toBe('https://www.eventbrite.at/e/123');
    expect(v(fields.link)).toBe('www.anna-yoga.at');
    const phone = parse('Workshop 20.2. 10 Uhr\nAnmeldung bei Anna: 0664 123 45 67');
    expect(v(phone.registration)).toBe('0664 123 45 67');
  });

  it('online only with a clear hint and no place', () => {
    expect(v(parse('Meditation 20.2. 19 Uhr via Zoom').isOnline)).toBe(true);
    expect(v(parse('Livestream am 20.2. um 19 Uhr').isOnline)).toBe(true);
    // "online anmelden" is no online event; Zoom plus an address is hybrid.
    expect(parse('Yoga 20.2. 19 Uhr, online anmelden').isOnline).toBeUndefined();
    expect(
      parse('Yoga 20.2. 19 Uhr\n📍 Studio, Marktstraße 3, Dornbirn\nauch via Zoom').isOnline
    ).toBeUndefined();
  });

  it('@names without e-mail addresses', () => {
    expect(findInstagramHandles('mit @anna.yoga und anna@example.at')).toEqual(['@anna.yoga']);
  });
});

describe('title and description', () => {
  it('first meaningful line without emojis, date and hashtags', () => {
    expect(v(parse('✨🌕 Vollmond-Meditation am 3.1. um 20 Uhr #vollmond').title)).toBe(
      'Vollmond-Meditation'
    );
    expect(v(parse('Hallo ihr Lieben,\n📅 Sa, 14.3.\nKakao & Klang').title)).toBe('Kakao & Klang');
    // A long sentence is no sure title.
    const long = parse(
      'Wir laden euch herzlich zu einem wunderbaren Abend voller Musik und Begegnung ein.'
    );
    expect(long.title?.confidence).toBe('low');
  });

  it('description keeps the original text, drops pure date / price lines and the title line', () => {
    const text =
      'Kakao & Klang\n📅 Sa, 14.3., 19 Uhr\n💰 35 €\n\nEin Abend zum Ankommen.\n- Kakao\n- Klang';
    const description = v(parse(text).description) as string;
    expect(description).toBe('Ein Abend zum Ankommen.\n- Kakao\n- Klang');
    expect(isPureFactsLine('Wann: Sa, 14.3., 19–21 Uhr')).toBe(true);
    expect(isPureFactsLine('Ein Abend am 14.3.')).toBe(false);
  });

  it('hashtag block and "Link in Bio" are removed when mapped, the rest is sanitized HTML', () => {
    const result = importText(
      'Kakao & Klang\nSa 14.3. 19 Uhr\nEin Abend <b>zum</b> Ankommen.\nLink in Bio\n#kakao #klang',
      '2026-02-01'
    );
    expect(result.patch.description).toContain('Ein Abend &lt;b&gt;zum&lt;/b&gt; Ankommen.');
    expect(result.patch.description).not.toMatch(/Link in Bio|#kakao|<b>/);
  });
});

describe('category and place', () => {
  it('only a clear category; unsure -> empty', () => {
    expect(importText('Yoga im Park\n20.2. 9 Uhr', '2026-12-15').patch.category).toBe('Yoga');
    expect(importText('Abendkreis\n20.2. 19 Uhr', '2026-12-15').patch.category).toBeUndefined();
  });

  it('Ort only for a sure hit: two different Orte -> empty', () => {
    expect(importText('Yoga 20.2. 9 Uhr\n📍 Dornbirn', '2026-12-15').patch.city).toBe('Dornbirn');
    const two = importText('Yoga am 20.2. 9 Uhr in Dornbirn und in Bregenz', '2026-12-15');
    expect(two.patch.city).toBeUndefined();
    expect(two.marks.city).toEqual({ kind: 'missing' });
  });
});

describe('pages (JSON-LD, Open Graph, page text)', () => {
  const page = {
    url: 'https://le-studio.at/kakao',
    jsonLd: [
      {
        type: 'Event',
        name: 'Kakao-Zeremonie',
        description: 'Ein Abend mit Kakao.\nUnd Klang.',
        startDate: '2027-03-14T19:00:00+01:00',
        endDate: '2027-03-14T21:30:00+01:00',
        location: { name: 'Le Studio', streetAddress: 'Steinebach 7', addressLocality: 'Dornbirn' },
        offers: [{ price: '35', priceCurrency: 'EUR', url: 'https://tickets.example/kakao' }],
      },
    ],
    openGraph: { title: 'Kakao | Le Studio', description: 'OG' },
    pageText: 'Kakao-Zeremonie am 14.3. um 19 Uhr. Kontakt: info@le-studio.at',
    images: ['https://le-studio.at/kakao.jpg'],
  };

  it('JSON-LD wins, then Open Graph, then the page text', () => {
    const { fields, eventFound } = fieldsFromPage(page, { today: '2026-12-15' });
    expect(eventFound).toBe(true);
    expect(v(fields.title)).toBe('Kakao-Zeremonie');
    expect(v(fields.date)).toBe('2027-03-14');
    expect(v(fields.time)).toBe('19:00');
    expect(v(fields.endTime)).toBe('21:30');
    expect(v(fields.address)).toBe('Le Studio, Steinebach 7, Dornbirn');
    expect(v(fields.price)).toBe(35);
    expect(v(fields.registration)).toBe('https://tickets.example/kakao');
    expect(v(fields.link)).toBe('https://le-studio.at/kakao');
    expect(v(fields.contact)).toBe('info@le-studio.at');
    expect(v(fields.description)).toBe('Ein Abend mit Kakao.\nUnd Klang.');
  });

  it('without JSON-LD: Open Graph title without the site name, dates from the page text', () => {
    const { fields } = fieldsFromPage(
      { ...page, jsonLd: [], openGraph: { title: 'Yin Yoga Abend | Studio Om', siteName: '' } },
      { today: '2026-12-15' }
    );
    expect(v(fields.title)).toBe('Yin Yoga Abend');
    expect(v(fields.date)).toBe('2027-03-14');
    expect(cleanPageTitle('Retreat – Anna Yoga', 'Anna Yoga')).toBe('Retreat');
  });

  it('mergeFields keeps the first sure value', () => {
    expect(
      mergeFields(
        { title: { value: 'A', confidence: 'low' } },
        { title: { value: 'B', confidence: 'high' } },
        { title: { value: 'C', confidence: 'high' } }
      ).title
    ).toEqual({ value: 'B', confidence: 'high' });
  });
});

describe('Eversports-style pages (Trello Magic Import, Kategorie)', () => {
  const page = {
    url: 'https://www.eversports.at/activity/d21c9730',
    jsonLd: [],
    openGraph: {
      title: 'Ashtanga Basic Flow, Anfänger*innen',
      description:
        'Sieh dir diese Yoga-Aktivität auf Eversports an! Eversports bietet tausende Klassen, Workshops und Sportplätze in deiner Umgebung.',
    },
    pageText: 'Tanz Bewegung Yoga Sound\nMittwoch 12:00 – 19:00',
    images: [],
  };

  it('takes the category from the platform text, but not its advert as description', () => {
    const { fields } = fieldsFromPage(page, { today: '2026-12-15' });
    expect(v(fields.category)).toBe('Yoga');
    expect(fields.description).toBeUndefined();
  });

  it('a booking platform page is the registration, not the website', () => {
    const { fields } = fieldsFromPage(page, { today: '2026-12-15' });
    expect(v(fields.registration)).toBe(page.url);
    expect(fields.link).toBeUndefined();
  });

  it('an unclear category is only a weak guess', () => {
    const { fields } = fieldsFromPage(
      { ...page, openGraph: { title: 'Abend' }, pageText: 'Tanz\nYoga\nYoga\nTanz\nYoga' },
      { today: '2026-12-15' }
    );
    expect(fields.category?.confidence).toBe('low');
  });
});
