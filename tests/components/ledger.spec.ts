import { describe, it, expect } from 'vitest';
import {
  parseLedgerAmount,
  validateLedgerFields,
  ledgerTotals,
  ledgerYears,
  entriesOfYear,
  sortLedger,
  ledgerToCsv,
  formatLedgerDate,
  formatLedgerAmount,
  formatLedgerCreator,
  attachmentProblem,
  attachmentPath,
} from '../../src/utils/ledger';

describe('parseLedgerAmount', () => {
  it('reads German and plain notation', () => {
    expect(parseLedgerAmount('12,50')).toBe(12.5);
    expect(parseLedgerAmount('1.234,50 €')).toBe(1234.5);
    expect(parseLedgerAmount('12.5')).toBe(12.5);
    expect(parseLedgerAmount(7)).toBe(7);
  });
  it('rejects junk', () => {
    expect(parseLedgerAmount('')).toBeNull();
    expect(parseLedgerAmount('abc')).toBeNull();
    expect(parseLedgerAmount('1,2,3')).toBeNull();
    expect(parseLedgerAmount('-5')).toBeNull();
  });
});

describe('validateLedgerFields', () => {
  const ok = { type: 'expense', date: '2026-10-29', amount: '12,5', description: ' Miete ' };
  it('normalises valid input', () => {
    expect(validateLedgerFields({ ...ok, category: ' ', note: '' })).toEqual({
      type: 'expense',
      date: '2026-10-29',
      amount: 12.5,
      description: 'Miete',
      category: null,
      note: null,
    });
  });
  it.each([
    [{ type: 'x' }, /Einnahme oder Ausgabe/],
    [{ date: '2026-02-31' }, /Datum/],
    [{ date: '29.10.2026' }, /Datum/],
    [{ amount: '0' }, /Betrag/],
    [{ amount: '' }, /Betrag/],
    [{ description: '  ' }, /Beschreibung/],
  ])('rejects %j', (patch, message) => {
    expect(() => validateLedgerFields({ ...ok, ...patch })).toThrow(message);
  });
});

describe('totals and filters', () => {
  const entries = [
    { id: 'a', type: 'income', date: '2026-03-01', amount: 0.1 },
    { id: 'b', type: 'income', date: '2026-03-02', amount: 0.2 },
    { id: 'c', type: 'expense', date: '2025-12-31', amount: 0.05 },
  ];
  it('sums in cents without float drift', () => {
    expect(ledgerTotals(entries)).toEqual({
      income: 0.3,
      expense: 0.05,
      balance: 0.25,
      other: {},
    });
  });
  it('ignores settled expenses in the totals', () => {
    const withSettled = [
      ...entries,
      { id: 'd', type: 'expense', date: '2026-03-03', amount: 50, settled: true },
    ];
    expect(ledgerTotals(withSettled)).toEqual(ledgerTotals(entries));
  });
  it('keeps CHF entries out of the euro totals and sums them separately', () => {
    const withChf = [
      ...entries,
      { id: 'd', type: 'income', date: '2026-03-03', amount: 10, currency: 'CHF' },
    ];
    expect(ledgerTotals(withChf)).toEqual({
      income: 0.3,
      expense: 0.05,
      balance: 0.25,
      other: { CHF: 10 },
    });
    expect(formatLedgerAmount(withChf[3])).toBe('10,00 CHF');
    expect(formatLedgerAmount(entries[0])).toMatch(/ €$/);
  });
  it('lists years newest first and always the current one', () => {
    expect(ledgerYears(entries, 2027)).toEqual(['2027', '2026', '2025']);
    expect(ledgerYears([], 2026)).toEqual(['2026']);
  });
  it('filters by year, "all" keeps everything', () => {
    expect(entriesOfYear(entries, '2025').map((e) => e.id)).toEqual(['c']);
    expect(entriesOfYear(entries, 'all')).toHaveLength(3);
  });
  it('sorts newest first', () => {
    expect(sortLedger(entries).map((e) => e.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('ledgerToCsv', () => {
  it('writes German CSV, signs expenses and neutralises formulas', () => {
    const csv = ledgerToCsv([
      {
        id: '1',
        type: 'income',
        date: '2026-10-29',
        amount: 25,
        description: 'Spende',
        source: 'mollie',
      },
      {
        id: '2',
        type: 'expense',
        date: '2026-10-01',
        amount: 12.5,
        description: '=SUM(A1)',
        note: 'a;b "c"',
      },
    ]);
    const lines = csv.replace('﻿', '').split('\r\n');
    expect(lines[0]).toBe('Datum;Art;Betrag;Währung;Beschreibung;Kategorie;Notiz;Quelle;Erledigt');
    expect(lines[1]).toBe(
      `${formatLedgerDate('2026-10-01')};Ausgabe;-12,50;EUR;'=SUM(A1);;"a;b ""c""";manuell;`
    );
    expect(lines[2]).toBe('29.10.2026;Einnahme;25,00;EUR;Spende;;;Mollie;');
  });
});

describe('receipts', () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });
  it('accepts photos and PDFs, rejects other types and big files', () => {
    expect(attachmentProblem(file('a.jpg', 'image/jpeg'))).toBeNull();
    expect(attachmentProblem(file('a.pdf', 'application/pdf'))).toBeNull();
    expect(attachmentProblem(file('a.zip', 'application/zip'))).toMatch(/kein Bild/);
    expect(attachmentProblem(file('a.pdf', 'application/pdf', 11 * 1024 * 1024))).toMatch(/10 MB/);
  });
  it('builds a path-safe storage path', () => {
    expect(attachmentPath('l1', file('Rechnung Mai/äö.pdf', 'application/pdf'), 5)).toMatch(
      /^ledger\/l1\/5_[\w.-]+\.pdf$/
    );
  });
});

describe('formatLedgerCreator', () => {
  const createdAt = { toMillis: () => Date.UTC(2026, 9, 29, 10, 30) };
  it('names the creator and the time', () => {
    expect(formatLedgerCreator({ createdByName: 'Anna', createdAt })).toMatch(
      /^Angelegt von Anna am 29\.10\.26/
    );
  });
  it('prefers the creator email when stored', () => {
    expect(
      formatLedgerCreator({ createdByName: 'Anna', createdByEmail: 'anna@x.at', createdAt })
    ).toMatch(/^Angelegt von anna@x\.at am /);
  });
  it('marks Mollie entries and falls back for old ones', () => {
    expect(formatLedgerCreator({ source: 'mollie', createdAt })).toMatch(/Mollie \(automatisch\)/);
    expect(formatLedgerCreator({ source: 'manual' })).toBe('Angelegt von Admin');
  });
});

import {
  filterLedger,
  ledgerCreatorOptions,
  ledgerCreatorKey,
  ledgerFiltersActive,
  EMPTY_LEDGER_FILTERS,
} from '../../src/utils/ledger';

describe('ledger filters', () => {
  const entries = [
    {
      id: '1',
      type: 'expense',
      date: '2026-03-01',
      amount: 20,
      description: 'Miete',
      category: 'Raum',
      createdBy: 'uidThomas1',
      createdByEmail: 'thomas@x.at',
    },
    {
      id: '2',
      type: 'expense',
      date: '2026-05-10',
      amount: 120.5,
      description: 'Druck Flyer',
      category: 'Werbung',
      createdBy: 'uidPeter22',
      createdByName: 'Peter',
    },
    {
      id: '3',
      type: 'income',
      date: '2026-05-11',
      amount: 50,
      description: 'Spende',
      source: 'mollie',
    },
    {
      id: '4',
      type: 'expense',
      date: '2025-12-31',
      amount: 9.99,
      description: 'Alt',
      note: 'Porto',
    },
    {
      id: '5',
      type: 'expense',
      date: '2026-06-01',
      amount: 15,
      description: 'Kaffee',
      createdBy: 'uidThomas1',
      createdByEmail: 'thomas@x.at',
    },
  ];
  const ids = (f: object) => filterLedger(entries, f).map((e) => e.id);

  it('keeps everything without filters', () => {
    expect(ids({})).toEqual(['1', '2', '3', '4', '5']);
    expect(ledgerFiltersActive(EMPTY_LEDGER_FILTERS)).toBe(false);
  });

  it('filters by type, date range (inclusive) and amount range', () => {
    expect(ids({ type: 'expense' })).toEqual(['1', '2', '4', '5']);
    expect(ids({ dateFrom: '2026-05-10', dateTo: '2026-06-01' })).toEqual(['2', '3', '5']);
    expect(ids({ amountMin: '20', amountMax: '120,50' })).toEqual(['1', '2', '3']);
    expect(ids({ amountMin: 'abc' })).toEqual(['1', '2', '3', '4', '5']);
  });

  it('filters by the uid that created the entry, Mollie and old entries without one', () => {
    expect(ids({ creator: 'uidThomas1' })).toEqual(['1', '5']);
    expect(ids({ creator: 'mollie' })).toEqual(['3']);
    expect(ids({ creator: 'unknown' })).toEqual(['4']);
    expect(ledgerCreatorKey(entries[3])).toBe('unknown');
  });

  it('combines filters and searches description, note and category', () => {
    expect(ids({ creator: 'uidThomas1', type: 'expense', amountMin: '16' })).toEqual(['1']);
    expect(ids({ search: 'porto' })).toEqual(['4']);
    expect(ids({ category: 'Werbung' })).toEqual(['2']);
  });

  it('lists creators by uid with e-mail or name, then Mollie and unknown', () => {
    const opts = ledgerCreatorOptions(entries);
    expect(opts.map((o) => [o.key, o.count])).toEqual([
      ['uidPeter22', 1],
      ['uidThomas1', 2],
      ['mollie', 1],
      ['unknown', 1],
    ]);
    expect(opts[1].label).toContain('thomas@x.at');
  });
});

import { ledgerFilterSummary, ledgerTotals as totalsOf } from '../../src/utils/ledger';

describe('ledger PDF', () => {
  it('describes the active filters', () => {
    expect(ledgerFilterSummary({}, { year: '2026' })).toEqual(['Jahr: 2026']);
    const lines = ledgerFilterSummary(
      { type: 'expense', creator: 'u1', amountMin: '10', dateFrom: '2026-01-01' },
      { year: 'all', creators: [{ key: 'u1', label: 'thomas@x.at (u1…)' }] }
    );
    expect(lines).toEqual([
      'Jahr: Alle',
      'Art: Ausgaben',
      'Datum ab: 01.01.2026',
      'Betrag ab: 10,00 €',
      'Angelegt von: thomas@x.at (u1…)',
    ]);
  });

  it('builds a real PDF with umlauts and the euro sign', async () => {
    const { buildLedgerPdf } = await import('../../src/utils/ledgerPdf');
    const entries = [
      {
        id: 'a',
        type: 'expense',
        date: '2026-03-01',
        amount: 20.5,
        description: 'Raummiete für Größe',
        category: 'Raum',
        createdByEmail: 'thomas@x.at',
      },
      {
        id: 'b',
        type: 'income',
        date: '2026-03-02',
        amount: 50,
        description: 'Spende',
        source: 'mollie',
      },
    ];
    const { doc, fileName } = await buildLedgerPdf({
      entries,
      totals: totalsOf(entries),
      filters: { type: 'all' },
      year: '2026',
      creators: [],
      now: new Date('2026-12-20T10:00:00Z'),
    });
    expect(fileName).toBe('einnahmen-ausgaben-2026.pdf');
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
    expect(doc.getNumberOfPages()).toBe(1);
  });
});
