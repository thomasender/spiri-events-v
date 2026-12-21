// Income/expense ledger (admin tab "Finanzen", collection `ledger`).
// Pure helpers, free of Firebase imports. `date` is a YYYY-MM-DD string and
// `amount` is always positive; `type` ('income' | 'expense') decides the sign.

import { DEFAULT_DONATION_CURRENCY, donationCurrencyOf } from '../lib/donationCurrency';

export const LEDGER_TYPES = ['income', 'expense'];
export const DESCRIPTION_MAX = 200;
export const CATEGORY_MAX = 60;
export const NOTE_MAX = 500;

export const ATTACHMENT_MAX_COUNT = 10;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
const ATTACHMENT_TYPES = ['application/pdf'];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Receipts are photos or PDFs, up to 10 MB. Returns a German message or null. */
export function attachmentProblem(file) {
  const type = String(file?.type ?? '');
  if (!type.startsWith('image/') && !ATTACHMENT_TYPES.includes(type)) {
    return `„${file?.name}“ ist kein Bild und kein PDF.`;
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return `„${file.name}“ ist größer als 10 MB.`;
  }
  return null;
}

/** Storage path of a receipt; the name is made path-safe and unique. */
export function attachmentPath(entryId, file, now = Date.now()) {
  const safe =
    String(file.name ?? 'beleg')
      .normalize('NFKD')
      .replace(/[^\w.-]+/g, '_')
      .slice(-80) || 'beleg';
  return `ledger/${entryId}/${now}_${safe}`;
}

export function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** "12,50" / "1.234,50" / "12.5" -> 12.5, otherwise null. */
export function parseLedgerAmount(input) {
  if (typeof input === 'number') {
    return Number.isFinite(input) ? Math.round(input * 100) / 100 : null;
  }
  let text = String(input ?? '')
    .trim()
    .replace(/\s|€/g, '');
  if (!text) return null;
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : null;
}

function isRealDate(value) {
  if (!DATE_PATTERN.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Validates form input; returns the fields to store. Throws a German message. */
export function validateLedgerFields(input) {
  if (!LEDGER_TYPES.includes(input.type)) {
    throw new Error('Bitte Einnahme oder Ausgabe wählen.');
  }
  const date = String(input.date ?? '');
  if (!isRealDate(date)) throw new Error('Bitte ein gültiges Datum wählen.');
  const amount = parseLedgerAmount(input.amount);
  if (amount === null || amount <= 0 || amount > 10_000_000) {
    throw new Error('Der Betrag muss größer als 0 sein, z. B. 12,50.');
  }
  const description = String(input.description ?? '').trim();
  if (!description) throw new Error('Bitte eine Beschreibung eingeben.');
  if (description.length > DESCRIPTION_MAX) {
    throw new Error(`Die Beschreibung darf höchstens ${DESCRIPTION_MAX} Zeichen lang sein.`);
  }
  const category = String(input.category ?? '').trim();
  if (category.length > CATEGORY_MAX) {
    throw new Error(`Die Kategorie darf höchstens ${CATEGORY_MAX} Zeichen lang sein.`);
  }
  const note = String(input.note ?? '').trim();
  if (note.length > NOTE_MAX) {
    throw new Error(`Die Notiz darf höchstens ${NOTE_MAX} Zeichen lang sein.`);
  }
  return {
    type: input.type,
    date,
    amount,
    description,
    category: category || null,
    note: note || null,
  };
}

/** Newest first; same day: newest created last-resort by id for a stable order. */
export function sortLedger(entries) {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  });
}

/** Years that have entries (newest first), always including `currentYear`. */
export function ledgerYears(entries, currentYear) {
  const years = new Set([String(currentYear)]);
  for (const e of entries) {
    if (typeof e.date === 'string' && DATE_PATTERN.test(e.date)) years.add(e.date.slice(0, 4));
  }
  return [...years].sort().reverse();
}

/** Entries of one year ('all' = no filter). */
export function entriesOfYear(entries, year) {
  if (year === 'all') return entries;
  return entries.filter((e) => typeof e.date === 'string' && e.date.startsWith(`${year}-`));
}

/** A settled ("erledigt") expense, e.g. paid out privately and since reimbursed, no longer counts. */
export function isLedgerSettled(entry) {
  return entry?.type === 'expense' && entry.settled === true;
}

// The books are in euros. Entries in another currency (CHF donations of Swiss
// regions, `currency: 'CHF'`; entries without `currency` are euros) are not
// added to the euro totals but summed per currency in `other` (signed balance).
export function ledgerTotals(entries) {
  let income = 0;
  let expense = 0;
  const otherCents = {};
  for (const e of entries) {
    if (isLedgerSettled(e)) continue;
    const cents = Math.round(Number(e.amount) * 100);
    if (!Number.isFinite(cents)) continue;
    const currency = donationCurrencyOf(e);
    if (currency !== DEFAULT_DONATION_CURRENCY) {
      const signed = e.type === 'expense' ? -cents : e.type === 'income' ? cents : 0;
      otherCents[currency] = (otherCents[currency] ?? 0) + signed;
      continue;
    }
    if (e.type === 'income') income += cents;
    else if (e.type === 'expense') expense += cents;
  }
  const other = Object.fromEntries(Object.entries(otherCents).map(([c, v]) => [c, v / 100]));
  return { income: income / 100, expense: expense / 100, balance: (income - expense) / 100, other };
}

function formatNumber(value) {
  return new Intl.NumberFormat('de-AT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatEuro(value) {
  return `${formatNumber(value)} €`;
}

/** Amount of a ledger entry in its own currency ("12,50 €", "12,50 CHF"). */
export function formatLedgerAmount(entry) {
  const currency = donationCurrencyOf(entry);
  return currency === DEFAULT_DONATION_CURRENCY
    ? formatEuro(entry.amount)
    : `${formatNumber(entry.amount)} ${currency}`;
}

/** "Angelegt von Anna am 29.10.2026" – read-only provenance of an entry. */
export function formatLedgerCreator(entry) {
  const who =
    entry.source === 'mollie'
      ? 'Mollie (automatisch)'
      : entry.createdByEmail || entry.createdByName || 'Admin';
  const millis = entry.createdAt?.toMillis?.();
  if (!Number.isFinite(millis)) return `Angelegt von ${who}`;
  const date = new Intl.DateTimeFormat('de-AT', {
    timeZone: 'Europe/Vienna',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(millis));
  return `Angelegt von ${who} am ${date}`;
}

/** "2026-10-29" -> "29.10.2026" */
export function formatLedgerDate(date) {
  if (!DATE_PATTERN.test(date ?? '')) return date ?? '';
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

function csvCell(value, { freeText = false } = {}) {
  const text = String(value ?? '');
  // Neutralise spreadsheet formulas typed into free-text fields.
  const safe = freeText && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// Byte order mark so German Excel opens the file as UTF-8.
const BOM = String.fromCharCode(0xfeff);

/** Semicolon CSV with comma decimals, opens correctly in German Excel. */
export function ledgerToCsv(entries) {
  const lines = [
    [
      'Datum',
      'Art',
      'Betrag',
      'Währung',
      'Beschreibung',
      'Kategorie',
      'Notiz',
      'Quelle',
      'Erledigt',
    ],
  ];
  for (const e of sortLedger(entries).reverse()) {
    const signed = e.type === 'expense' ? -e.amount : e.amount;
    lines.push([
      csvCell(formatLedgerDate(e.date)),
      csvCell(e.type === 'income' ? 'Einnahme' : 'Ausgabe'),
      csvCell(signed.toFixed(2).replace('.', ',')),
      csvCell(donationCurrencyOf(e)),
      csvCell(e.description, { freeText: true }),
      csvCell(e.category ?? '', { freeText: true }),
      csvCell(e.note ?? '', { freeText: true }),
      csvCell(e.source === 'mollie' ? 'Mollie' : 'manuell'),
      csvCell(isLedgerSettled(e) ? 'ja' : ''),
    ]);
  }
  return `${BOM}${lines.map((r) => r.join(';')).join('\r\n')}`;
}

// ── Filter (Finanzen) ──────────────────────────────────────────────────────

export const CREATOR_MOLLIE = 'mollie';
export const CREATOR_UNKNOWN = 'unknown';

export const EMPTY_LEDGER_FILTERS = Object.freeze({
  type: 'all', // 'all' | 'income' | 'expense'
  dateFrom: '', // YYYY-MM-DD
  dateTo: '',
  amountMin: '', // as typed: "12,50"
  amountMax: '',
  creator: 'all', // uid | CREATOR_MOLLIE | CREATOR_UNKNOWN
  category: 'all',
  search: '',
});

/**
 * Who an entry belongs to for the filter: the uid that created it (`createdBy`), 'mollie' for the
 * automatic donations, 'unknown' for old manual entries that stored no uid.
 */
export function ledgerCreatorKey(entry) {
  if (entry.source === 'mollie') return CREATOR_MOLLIE;
  return typeof entry.createdBy === 'string' && entry.createdBy ? entry.createdBy : CREATOR_UNKNOWN;
}

/**
 * Options of the "Angelegt von" filter, built from the stored data: one per creator uid (label =
 * newest e-mail or name, plus the uid shortened), then Mollie and "ohne Angabe" if present.
 * Each option carries how many entries it has.
 */
export function ledgerCreatorOptions(entries) {
  const byKey = new Map();
  for (const e of sortLedger(entries)) {
    const key = ledgerCreatorKey(e);
    const option = byKey.get(key) ?? { key, label: '', count: 0 };
    option.count += 1;
    // sortLedger is newest first, so the first non-empty name wins.
    if (!option.label && key !== CREATOR_MOLLIE && key !== CREATOR_UNKNOWN) {
      option.label = e.createdByEmail || e.createdByName || '';
    }
    byKey.set(key, option);
  }
  const people = [];
  let mollie = null;
  let unknown = null;
  for (const option of byKey.values()) {
    if (option.key === CREATOR_MOLLIE) mollie = { ...option, label: 'Mollie (automatisch)' };
    else if (option.key === CREATOR_UNKNOWN) {
      unknown = { ...option, label: 'Ohne Angabe (ältere Buchungen)' };
    } else {
      const uid = `${option.key.slice(0, 6)}…`;
      people.push({ ...option, label: option.label ? `${option.label} (${uid})` : option.key });
    }
  }
  people.sort((a, b) => a.label.localeCompare(b.label, 'de'));
  return [...people, ...(mollie ? [mollie] : []), ...(unknown ? [unknown] : [])];
}

export function ledgerFiltersActive(filters) {
  return Object.keys(EMPTY_LEDGER_FILTERS).some((k) => filters[k] !== EMPTY_LEDGER_FILTERS[k]);
}

/** All filters are combined with AND; empty or unreadable values are ignored. */
export function filterLedger(entries, filters) {
  const f = { ...EMPTY_LEDGER_FILTERS, ...filters };
  const min = parseLedgerAmount(f.amountMin);
  const max = parseLedgerAmount(f.amountMax);
  const from = DATE_PATTERN.test(f.dateFrom) ? f.dateFrom : null;
  const to = DATE_PATTERN.test(f.dateTo) ? f.dateTo : null;
  const needle = String(f.search ?? '')
    .trim()
    .toLowerCase();
  return entries.filter((e) => {
    if (f.type !== 'all' && e.type !== f.type) return false;
    if (from && !(typeof e.date === 'string' && e.date >= from)) return false;
    if (to && !(typeof e.date === 'string' && e.date <= to)) return false;
    const amount = Number(e.amount);
    if (min !== null && !(amount >= min)) return false;
    if (max !== null && !(amount <= max)) return false;
    if (f.creator !== 'all' && ledgerCreatorKey(e) !== f.creator) return false;
    if (f.category !== 'all' && (e.category ?? '') !== f.category) return false;
    if (needle) {
      const hay = `${e.description ?? ''} ${e.note ?? ''} ${e.category ?? ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

/** Human-readable lines for the active filters (PDF header), e.g. "Art: Ausgaben". */
export function ledgerFilterSummary(filters, { year = 'all', creators = [] } = {}) {
  const f = { ...EMPTY_LEDGER_FILTERS, ...filters };
  const lines = [`Jahr: ${year === 'all' ? 'Alle' : year}`];
  if (f.type !== 'all') lines.push(`Art: ${f.type === 'income' ? 'Einnahmen' : 'Ausgaben'}`);
  if (DATE_PATTERN.test(f.dateFrom)) lines.push(`Datum ab: ${formatLedgerDate(f.dateFrom)}`);
  if (DATE_PATTERN.test(f.dateTo)) lines.push(`Datum bis: ${formatLedgerDate(f.dateTo)}`);
  const min = parseLedgerAmount(f.amountMin);
  const max = parseLedgerAmount(f.amountMax);
  if (min !== null) lines.push(`Betrag ab: ${formatEuro(min)}`);
  if (max !== null) lines.push(`Betrag bis: ${formatEuro(max)}`);
  if (f.creator !== 'all') {
    const option = creators.find((c) => c.key === f.creator);
    lines.push(`Angelegt von: ${option?.label ?? f.creator}`);
  }
  if (f.category !== 'all') lines.push(`Kategorie: ${f.category}`);
  if (String(f.search).trim()) lines.push(`Suche: „${String(f.search).trim()}“`);
  return lines;
}
