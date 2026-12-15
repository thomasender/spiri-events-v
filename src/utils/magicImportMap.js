// Magic Import (docs/magic-import.md): the `fields` of the rule-based reader
// (magicImportParse.js) -> the fields of the event wizard. Pure, no React, no Firebase.
//
// Ground rules (Trello "Magic Import"):
//  - Only sure values ("high") are used; everything else stays empty.
//  - Nothing the person already filled in is overwritten. Answers merely remembered from the
//    last event (`remembered`: Kategorie, Ort, Anmeldung, Webseite, Beitrag) and left
//    untouched count as free: the page knows better than yesterday's event. Veranstalter, Kontakt, Ort and Adresse get a suggestion
//    ("Gefunden: … · Übernehmen") instead; Instagram names are only ever suggested.
//  - The organizer e-mail and the Social-Media consent are never touched.
//  - A value set by an earlier import and left unchanged counts as free again, so a second
//    import may replace it.
import { matchCategory } from './categoryMapping.js';
import { todayInVienna } from './magicImportParse.js';
import { sanitizeHtml, MAX_DESCRIPTION_LENGTH } from './sanitize.js';
import { KONTAKT_MAX_LENGTH, REGISTRATION_MAX_LENGTH, TITLE_MAX_LENGTH } from './contactFormat.js';

export const FEE_NOTE_MAX_LENGTH = 21;
export const RECURRENCE_MAX_DAYS = 180;
const PLACE_MAX_LENGTH = 300;
const LINK_MAX_LENGTH = 500;
const MAX_CUSTOM_DATES = 50;

/** Wizard step of every field the import can mark (EventFormWizard STEPS). */
export const MAGIC_FIELD_STEPS = {
  'organizer.name': 1,
  kontakt: 1,
  registration: 1,
  title: 2,
  description: 2,
  link: 2,
  date: 3,
  time: 3,
  endTime: 3,
  endDate: 3,
  city: 3,
  place: 3,
  isOnline: 3,
  category: 3,
  contribution: 3,
  fee: 3,
  feeMax: 3,
  feeNote: 3,
  priceCurrency: 3,
  firstSessionFree: 3,
  recurrence: 3,
  recurrenceEndDate: 3,
  customDates: 3,
};

const MONTHLY_KINDS = ['weekly', 'biweekly', 'monthly', 'monthlyWeekday'];

export const MAGIC_HINTS = {
  filled: 'Automatisch übernommen, bitte prüfen',
  missing: 'Nicht in der Quelle gefunden, bitte ergänzen',
  pastDate: 'Dieses Datum liegt in der Vergangenheit, bitte prüfen.',
  titleShortened: `Auf ${TITLE_MAX_LENGTH} Zeichen gekürzt, bitte prüfen.`,
  descriptionShortened: `Auf ${MAX_DESCRIPTION_LENGTH} Zeichen gekürzt, bitte prüfen.`,
  recurrenceCapped: `Auf ${RECURRENCE_MAX_DAYS} Tage begrenzt, bitte prüfen.`,
  longWindow: 'Die Zeitspanne ist sehr lang, vielleicht sind das Öffnungszeiten. Bitte prüfen.',
  contributionDefault: 'Kein Preis gefunden: „Kostenlos“ ist nur vorausgewählt, bitte prüfen.',
};

// ── Dates ─────────────────────────────────────────────────────────────

/** "YYYY-MM-DD" of `now` in Europe/Vienna. */
export { todayInVienna };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIso(iso) {
  if (!ISO_DATE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/**
 * "YYYY-MM-DD" stays as it is; "--MM-DD" (the source named no year) becomes the next such
 * day on or after `notBefore` (today, or the first date of a series). Null for anything else.
 */
export function resolveDate(value, notBefore) {
  if (typeof value !== 'string') return null;
  if (isValidIso(value)) return value;
  const m = /^--(\d{2})-(\d{2})$/.exec(value);
  if (!m || !ISO_DATE.test(notBefore ?? '')) return null;
  const startYear = Number(notBefore.slice(0, 4));
  // 29 February: the next leap year at the latest.
  for (let year = startYear; year <= startYear + 8; year += 1) {
    const candidate = `${year}-${m[1]}-${m[2]}`;
    if (isValidIso(candidate) && candidate >= notBefore) return candidate;
  }
  return null;
}

/**
 * For the single dates of a list ("7.12., 14.12., 11.1."): "--MM-DD" becomes the occurrence
 * nearest to `today` (last, this or next year), so a date that has just passed stays in the
 * past (and is dropped by the caller) instead of jumping a year ahead.
 */
export function resolveNearestDate(value, today) {
  if (typeof value !== 'string') return null;
  if (isValidIso(value)) return value;
  const m = /^--(\d{2})-(\d{2})$/.exec(value);
  if (!m || !ISO_DATE.test(today ?? '')) return null;
  const year = Number(today.slice(0, 4));
  const dayMs = (iso) => Date.parse(`${iso}T12:00:00Z`);
  let best = null;
  for (const y of [year - 1, year, year + 1]) {
    const candidate = `${y}-${m[1]}-${m[2]}`;
    if (!isValidIso(candidate)) continue;
    const distance = Math.abs(dayMs(candidate) - dayMs(today));
    if (!best || distance < best.distance) best = { candidate, distance };
  }
  return best?.candidate ?? null;
}

// ── Text ──────────────────────────────────────────────────────────────

const PICTOGRAPHS = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;

/** Title without emojis and hashtags, at most TITLE_MAX_LENGTH (cut at a word). */
export function cleanTitle(text) {
  let title = String(text ?? '')
    .replace(PICTOGRAPHS, ' ')
    .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|:·•,]+|[\s\-–—|:·•,]+$/g, '')
    .trim();
  let shortened = false;
  if (title.length > TITLE_MAX_LENGTH) {
    const cut = title.slice(0, TITLE_MAX_LENGTH + 1);
    const space = cut.lastIndexOf(' ');
    title = (space > TITLE_MAX_LENGTH / 2 ? cut.slice(0, space) : cut.slice(0, TITLE_MAX_LENGTH))
      .replace(/[\s\-–—|:·•,]+$/, '')
      .trim();
    shortened = true;
  }
  return { title, shortened };
}

const HASHTAG_LINE = /^\s*(?:#[\p{L}\p{N}_]+[\s.,;:!·•|]*)+$/u;
const TRAILING_HASHTAGS = /(?:\s+#[\p{L}\p{N}_]+)+[\s.]*$/u;
const LINK_IN_BIO = /\blink\s+(?:in|im)\s+(?:der\s+|meiner\s+)?bio\b/i;

/**
 * The description text as it came from the source, tidied: hashtag lines and trailing
 * hashtags removed, inline hashtags turned into words, "Link in Bio" lines dropped, at most
 * MAX_DESCRIPTION_LENGTH characters (cut at a paragraph or sentence). Returns `{ text,
 * truncated }`.
 */
export function cleanDescriptionText(raw) {
  const lines = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .filter((line) => !HASHTAG_LINE.test(line) && !LINK_IN_BIO.test(line))
    .map((line) => line.replace(TRAILING_HASHTAGS, ''))
    .map((line) => line.replace(/(^|[\s(])#(\p{L}[\p{L}\p{N}_]*)/gu, '$1$2'));
  let text = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  let truncated = false;
  if (text.length > MAX_DESCRIPTION_LENGTH) {
    truncated = true;
    const limit = MAX_DESCRIPTION_LENGTH - 1;
    const head = text.slice(0, limit);
    const paragraph = head.lastIndexOf('\n\n');
    const sentence = Math.max(
      head.lastIndexOf('. '),
      head.lastIndexOf('! '),
      head.lastIndexOf('? ')
    );
    const cutAt =
      paragraph > limit / 2
        ? paragraph
        : sentence > limit / 2
          ? sentence + 1
          : head.lastIndexOf(' ');
    text = `${head.slice(0, cutAt > 0 ? cutAt : limit).trim()}…`;
  }
  return { text, truncated };
}

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inline(line) {
  return escapeHtml(line)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(
      /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)]/g,
      (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
    );
}

const BULLET = /^\s*[-•*–]\s+/;
const NUMBERED = /^\s*\d{1,2}[.)]\s+/;

/**
 * Plain text -> the HTML of the rich-text editor: paragraphs, line breaks, bullet and
 * numbered lists, **bold**, links. Everything is escaped first and sanitised at the end, so
 * the source can never inject markup.
 */
export function descriptionTextToHtml(text) {
  return sanitizeHtml(buildDescriptionHtml(text));
}

/** The markup of `descriptionTextToHtml` before sanitising (escaped, our own tags only). */
export function buildDescriptionHtml(text) {
  const parts = [];
  for (const block of String(text ?? '').split(/\n{2,}/)) {
    const lines = block.split('\n').filter((l) => l.trim());
    let i = 0;
    while (i < lines.length) {
      const listKind = BULLET.test(lines[i]) ? 'ul' : NUMBERED.test(lines[i]) ? 'ol' : null;
      if (listKind) {
        const marker = listKind === 'ul' ? BULLET : NUMBERED;
        const items = [];
        while (i < lines.length && marker.test(lines[i])) {
          items.push(`<li>${inline(lines[i].replace(marker, '').trim())}</li>`);
          i += 1;
        }
        parts.push(`<${listKind}>${items.join('')}</${listKind}>`);
        continue;
      }
      const para = [];
      while (i < lines.length && !BULLET.test(lines[i]) && !NUMBERED.test(lines[i])) {
        para.push(inline(lines[i].trim()));
        i += 1;
      }
      parts.push(`<p>${para.join('<br>')}</p>`);
    }
  }
  return parts.join('');
}

// ── Form fields ───────────────────────────────────────────────────────

/** The current value of a marked field (`organizer.name` is nested). */
export function fieldValue(formData, key) {
  if (key === 'organizer.name') return formData?.organizer?.name ?? '';
  return formData?.[key];
}

const stripTags = (html) =>
  String(html ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();

/** Is the field still at its empty / default value? */
export function isFieldEmpty(formData, key) {
  const value = fieldValue(formData, key);
  switch (key) {
    case 'description':
      return stripTags(value) === '';
    case 'contribution':
      return (
        (value ?? 'free') === 'free' &&
        !String(formData?.fee ?? '').trim() &&
        !String(formData?.feeMax ?? '').trim()
      );
    case 'recurrence':
      return (value ?? 'none') === 'none';
    case 'priceCurrency':
      return !value || value === 'EUR';
    case 'isOnline':
    case 'firstSessionFree':
      return value !== true;
    case 'customDates':
      return !Array.isArray(value) || value.length === 0;
    default:
      return typeof value === 'string' ? value.trim() === '' : value == null;
  }
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const fold = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/** 'filled' (set by the import, unchanged since), 'missing' (still empty) or null. */
export function magicFieldState(marks, formData, key) {
  const mark = marks?.[key];
  if (!mark) return null;
  if (mark.kind === 'filled') return same(fieldValue(formData, key), mark.value) ? 'filled' : null;
  if (mark.kind === 'missing') return isFieldEmpty(formData, key) ? 'missing' : null;
  return null;
}

/** The first wizard step with a marked field (filled or missing), or null. */
export function firstMarkedStep(marks, formData) {
  let first = null;
  for (const key of Object.keys(marks ?? {})) {
    if (!magicFieldState(marks, formData, key)) continue;
    const step = MAGIC_FIELD_STEPS[key];
    if (step && (first === null || step < first)) first = step;
  }
  return first;
}

/**
 * Place names from the reader, in tiers (`[['Dornbirn'], ['Le Studio'], ...]`, or one string)
 * -> the Ort, only when the first tier with any hit has exactly ONE distinct hit (an Ort
 * named twice in different ways is fine, two different Orte are not: then nothing).
 */
export function resolvePlaceCandidates(value, resolvePlace) {
  const tiers = typeof value === 'string' ? [[value]] : Array.isArray(value) ? value : [];
  for (const tier of tiers) {
    const names = typeof tier === 'string' ? [tier] : Array.isArray(tier) ? tier : [];
    const hits = new Map();
    for (const name of names) {
      const place = typeof name === 'string' && name.trim() ? resolvePlace(name.trim()) : null;
      if (place?.city) hits.set(`${place.city}|${place.bezirk ?? ''}`, place);
    }
    if (hits.size === 1) return [...hits.values()][0];
    if (hits.size > 1) return null;
  }
  return null;
}

/** The existing category (spelling of the list) for a guess, or '' when unsure. */
export function pickCategory(guess, title, categories = []) {
  const list = Array.isArray(categories) ? categories : [];
  const find = (name) => list.find((c) => fold(c) === fold(name)) ?? '';
  const exact = guess ? find(guess) : '';
  if (exact) return exact;
  // A category of the list named as a word in the title ("Yoga am Morgen").
  const words = ` ${fold(title).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const named = list.filter((c) => c.length >= 3 && words.includes(` ${fold(c)} `));
  if (named.length === 1) return named[0];
  const mapped = matchCategory(guess ?? '', title ?? '');
  return mapped ? find(mapped) : '';
}

const money = (n) => (Number.isFinite(n) ? n.toFixed(2) : '');

/**
 * The callable's answer -> what changes in the wizard.
 *
 * Input: `formData` (wizard state), `fields` (normalised AI answer), `today` (Europe/Vienna),
 * `sourceUrl` (the link that was read, or null), `categories` (the Kategorie list),
 * `resolvePlace(city, postalCode)` -> `{ city, bezirk, regionId }` only for a SURE match,
 * `onlineAllowed` (the wizard offers the Online box), `previousMarks` (marks of an earlier
 * import).
 *
 * Output: `{ patch, marks, hints, suggestions, instagramHandles, filledCount }`. `patch` is
 * merged into formData; `marks[key]` is `{ kind: 'filled', value }` or `{ kind: 'missing' }`;
 * `suggestions[key]` is `{ label, patch }` for "Gefunden: … · Übernehmen".
 */
export function mapMagicImport({
  formData,
  fields,
  today,
  sourceUrl = null,
  categories = [],
  resolvePlace = () => null,
  onlineAllowed = true,
  previousMarks = {},
  remembered = {},
}) {
  const sure = (key) => {
    const f = fields?.[key];
    return f && f.confidence === 'high' ? f.value : null;
  };
  const patch = {};
  const marks = {};
  const hints = {};
  const suggestions = {};
  const ownedByImport = (key) =>
    previousMarks?.[key]?.kind === 'filled' &&
    same(fieldValue(formData, key), previousMarks[key].value);
  const isRemembered = (key) =>
    Object.hasOwn(remembered ?? {}, key) &&
    !isFieldEmpty({ ...formData, ...remembered }, key) &&
    same(fieldValue(formData, key), remembered[key]);
  const free = (key) => isFieldEmpty(formData, key) || ownedByImport(key) || isRemembered(key);
  const fill = (key, value) => {
    patch[key] = value;
    marks[key] = { kind: 'filled', value };
  };
  // A hint the reader attached (e.g. weekday and date do not fit).
  for (const [key, f] of Object.entries(fields ?? {})) {
    if (f?.hint && f.confidence === 'high') hints[key] = f.hint;
  }

  // Veranstalter & Kontakt: fill only an empty field, otherwise suggest.
  const organizer = sure('organizer');
  if (typeof organizer === 'string' && organizer.length <= 120) {
    if (free('organizer.name')) {
      patch.organizer = { ...(formData.organizer ?? {}), name: organizer };
      marks['organizer.name'] = { kind: 'filled', value: organizer };
    } else if (fold(organizer) !== fold(formData.organizer?.name)) {
      suggestions['organizer.name'] = {
        label: organizer,
        patch: { organizer: { ...(formData.organizer ?? {}), name: organizer } },
      };
    }
  }
  const contact = sure('contact');
  if (typeof contact === 'string' && contact.length <= KONTAKT_MAX_LENGTH) {
    if (free('kontakt')) fill('kontakt', contact);
    else if (fold(contact) !== fold(formData.kontakt)) {
      suggestions.kontakt = { label: contact, patch: { kontakt: contact } };
    }
  }
  const registration = sure('registration');
  if (
    typeof registration === 'string' &&
    registration.length <= REGISTRATION_MAX_LENGTH &&
    free('registration')
  ) {
    fill('registration', registration);
  }

  // Event-Infos
  const rawTitle = sure('title');
  if (typeof rawTitle === 'string' && free('title')) {
    const { title, shortened } = cleanTitle(rawTitle);
    if (title) {
      fill('title', title);
      if (shortened) hints.title = MAGIC_HINTS.titleShortened;
    }
  }
  const rawDescription = sure('description');
  if (typeof rawDescription === 'string' && free('description')) {
    const { text, truncated } = cleanDescriptionText(rawDescription);
    const html = text ? descriptionTextToHtml(text) : '';
    if (stripTags(html)) {
      fill('description', html);
      if (truncated) hints.description = MAGIC_HINTS.descriptionShortened;
    }
  }
  const link = sure('link') ?? sourceUrl;
  if (typeof link === 'string' && link.length <= LINK_MAX_LENGTH && free('link')) {
    if (link !== patch.registration) fill('link', link);
  }

  // Details: dates and times
  const recurrence = sure('recurrence');
  const customDates = Array.isArray(sure('customDates')) ? sure('customDates') : [];
  let date = resolveDate(sure('date'), today);
  const resolvedCustom = [
    ...new Set(customDates.map((d) => resolveNearestDate(d, today)).filter(Boolean)),
  ]
    .filter((d) => d >= today)
    .sort();
  if (!date && recurrence === 'custom' && resolvedCustom.length) date = resolvedCustom[0];
  const dateFree = free('date');
  if (date && dateFree) {
    fill('date', date);
    if (date < today) hints.date = MAGIC_HINTS.pastDate;
  }
  const baseDate = dateFree ? (date ?? formData.date) : formData.date;

  const time = sure('time');
  if (time && free('time')) fill('time', time);
  const startTime = patch.time ?? formData.time;

  const usesRecurrence = Boolean(recurrence && recurrence !== 'none');
  const endDate = baseDate ? resolveDate(sure('endDate'), baseDate) : null;
  if (endDate && endDate > baseDate && !usesRecurrence && free('endDate')) {
    fill('endDate', endDate);
  }
  const endTime = sure('endTime');
  if (
    endTime &&
    free('endTime') &&
    (patch.endDate || formData.endDate || !startTime || endTime > startTime)
  ) {
    fill('endTime', endTime);
    const span = (m) => Number(m.slice(0, 2)) * 60 + Number(m.slice(3, 5));
    if (startTime && endTime > startTime && span(endTime) - span(startTime) > 6 * 60) {
      hints.endTime = MAGIC_HINTS.longWindow;
    }
  }

  // Wiederholung
  if (usesRecurrence && free('recurrence') && baseDate) {
    if (MONTHLY_KINDS.includes(recurrence)) {
      fill('recurrence', recurrence);
      let until = resolveDate(sure('recurrenceEndDate'), baseDate);
      if (until && until > baseDate) {
        const max = addDays(baseDate, RECURRENCE_MAX_DAYS);
        if (until > max) {
          until = max;
          hints.recurrenceEndDate = MAGIC_HINTS.recurrenceCapped;
        }
        fill('recurrenceEndDate', until);
      }
    } else if (recurrence === 'custom') {
      const others = resolvedCustom.filter((d) => d > baseDate).slice(0, MAX_CUSTOM_DATES);
      if (others.length) {
        fill('recurrence', 'custom');
        fill('customDates', others);
      }
    }
  }

  // Ort, Adresse, Online
  const isOnline = sure('isOnline') === true;
  if (isOnline && onlineAllowed && free('city') && free('place') && free('isOnline')) {
    fill('isOnline', true);
    Object.assign(patch, { city: '', bezirk: '', placeRegionId: '', cityPicked: false, place: '' });
  } else if (!isOnline) {
    const place = resolvePlaceCandidates(sure('city'), resolvePlace);
    if (place?.city) {
      const placePatch = {
        city: place.city,
        bezirk: place.bezirk ?? '',
        placeRegionId: place.regionId ?? '',
        cityPicked: true,
        isOnline: false,
      };
      // An address with a postcode that fits the place beats a place that is only remembered.
      const sureAddress = sure('address');
      const strongAddress =
        typeof sureAddress === 'string' &&
        /\b\d{4}\b/.test(sureAddress) &&
        fold(sureAddress).includes(fold(place.city));
      if ((free('city') || (strongAddress && free('place'))) && !formData.isOnline) {
        Object.assign(patch, placePatch);
        marks.city = { kind: 'filled', value: place.city };
      } else if (fold(place.city) !== fold(formData.city)) {
        suggestions.city = { label: place.city, patch: placePatch };
      }
    }
    const address = sure('address');
    if (typeof address === 'string' && address.length <= PLACE_MAX_LENGTH) {
      if (free('place') && !formData.isOnline) fill('place', address);
      else if (fold(address) !== fold(formData.place)) {
        suggestions.place = { label: address, patch: { place: address, isOnline: false } };
      }
    }
  }

  // Kategorie
  const category = pickCategory(sure('category'), patch.title ?? rawTitle, categories);
  if (category && free('category')) fill('category', category);
  else if (!category && free('category')) {
    // Not sure: offer the best guess as a suggestion and mark the field as open.
    const guess = fields?.category?.confidence === 'low' ? fields.category.value : null;
    const guessed = guess ? pickCategory(guess, '', categories) : '';
    if (guessed && fold(guessed) !== fold(formData.category)) {
      suggestions.category = { label: guessed, patch: { category: guessed } };
    }
    marks.category = { kind: 'missing' };
  }

  // Beitrag
  let priceType = sure('priceType') ?? (Number.isFinite(sure('price')) ? 'fee' : null);
  if (priceType === 'fee' && sure('price') === 0 && !(sure('priceMax') > 0)) priceType = 'free';
  if (priceType && free('contribution')) {
    fill('contribution', priceType);
    if (priceType === 'fee') {
      const price = sure('price');
      const priceMax = sure('priceMax');
      if (Number.isFinite(price)) {
        fill('fee', money(price));
        if (Number.isFinite(priceMax) && priceMax > price) fill('feeMax', money(priceMax));
      }
      const unit = sure('priceUnit');
      if (typeof unit === 'string' && unit.length <= FEE_NOTE_MAX_LENGTH && free('feeNote')) {
        fill('feeNote', unit);
      }
      const currency = sure('currency');
      if (currency && currency !== (formData.priceCurrency || 'EUR') && free('priceCurrency')) {
        fill('priceCurrency', currency);
      }
      if (sure('firstUnitFree') === true && free('firstSessionFree')) {
        fill('firstSessionFree', true);
      }
    }
  }

  // No price in the source: "Kostenlos" stays the preselection, but it is marked.
  if (!priceType && isFieldEmpty(formData, 'contribution')) {
    marks.contribution = { kind: 'missing' };
    hints.contribution = MAGIC_HINTS.contributionDefault;
  }

  // Required fields still empty after the import.
  const next = { ...formData, ...patch };
  const required = [
    'organizer.name',
    'kontakt',
    'title',
    'description',
    'date',
    'time',
    'category',
  ];
  if (!next.isOnline) required.push('city');
  if (MONTHLY_KINDS.includes(next.recurrence)) required.push('recurrenceEndDate');
  for (const key of required) {
    if (!marks[key] && isFieldEmpty(next, key)) marks[key] = { kind: 'missing' };
  }

  const handles = sure('instagramHandles');
  const filledCount = Object.values(marks).filter((m) => m.kind === 'filled').length;
  return {
    patch,
    marks,
    hints,
    suggestions,
    instagramHandles: Array.isArray(handles) ? handles : [],
    filledCount,
  };
}
