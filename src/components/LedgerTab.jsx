import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Download, FileText, Wallet, AlertTriangle, X } from 'lucide-react';
import { useLedger } from '../hooks/useLedger';
import LedgerEditDialog from './LedgerEditDialog';
import LedgerAttachmentLink from './LedgerAttachmentLink';
import ConfirmDialog from './ConfirmDialog';
import {
  EMPTY_LEDGER_FILTERS,
  entriesOfYear,
  filterLedger,
  ledgerCreatorOptions,
  ledgerFiltersActive,
  formatEuro,
  isLedgerSettled,
  formatLedgerAmount,
  formatLedgerCreator,
  formatLedgerDate,
  ledgerToCsv,
  ledgerTotals,
  ledgerYears,
  sortLedger,
} from '../utils/ledger';
import './LedgerTab.css';

async function downloadPdf(args) {
  const { downloadLedgerPdf } = await import('../utils/ledgerPdf');
  await downloadLedgerPdf(args);
}

function downloadCsv(entries, year) {
  const blob = new Blob([ledgerToCsv(entries)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `einnahmen-ausgaben-${year}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

// Admin tab "Finanzen": simple income/expense statement. Super-Admins only.
// Mollie donations arrive on their own (mollieWebhook); every entry, manual or
// automatic, can be edited or deleted.
export default function LedgerTab() {
  const { entries, loading, error, isAdmin, addEntry, updateEntry, setSettled, deleteEntry } =
    useLedger();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(String(currentYear));
  const [dialog, setDialog] = useState(null); // { mode, entry }
  const [pendingDelete, setPendingDelete] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const years = useMemo(() => ledgerYears(entries, currentYear), [entries, currentYear]);
  const [filters, setFilters] = useState(EMPTY_LEDGER_FILTERS);
  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const creators = useMemo(() => ledgerCreatorOptions(entries), [entries]);
  const filtersActive = ledgerFiltersActive(filters);
  const visible = useMemo(
    () => sortLedger(filterLedger(entriesOfYear(entries, year), filters)),
    [entries, year, filters]
  );
  const totals = useMemo(() => ledgerTotals(visible), [visible]);
  const settledCount = useMemo(() => visible.filter(isLedgerSettled).length, [visible]);
  const categories = useMemo(
    () => [...new Set(entries.map((e) => e.category).filter(Boolean))].sort(),
    [entries]
  );

  if (!isAdmin) return null;

  async function handleSave(draft, files) {
    if (dialog.mode === 'create') await addEntry(draft, files.newFiles);
    else await updateEntry(dialog.entry, draft, files);
    setDialog(null);
  }

  async function handleSettled(entry, checked) {
    setActionError(null);
    try {
      await setSettled(entry, checked);
    } catch (err) {
      setActionError(err?.message ?? 'Speichern fehlgeschlagen.');
    }
  }

  async function handleDelete() {
    const target = pendingDelete;
    setPendingDelete(null);
    setActionError(null);
    try {
      await deleteEntry(target);
    } catch (err) {
      setActionError(err?.message ?? 'Löschen fehlgeschlagen.');
    }
  }

  return (
    <div className="ledger-tab" data-testid="ledger-tab">
      <div className="ledger-tab-toolbar">
        <label className="ledger-tab-year">
          <span>Jahr</span>
          <select value={year} onChange={(e) => setYear(e.target.value)} data-testid="ledger-year">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            <option value="all">Alle</option>
          </select>
        </label>
        <div className="ledger-tab-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadCsv(visible, year)}
            disabled={visible.length === 0}
            data-testid="ledger-export"
          >
            <Download size={16} aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              setActionError(null);
              setPdfBusy(true);
              try {
                await downloadPdf({ entries: visible, totals, filters, year, creators });
              } catch (err) {
                console.warn('Ledger PDF failed:', err?.message || err);
                setActionError('Das PDF konnte nicht erstellt werden.');
              } finally {
                setPdfBusy(false);
              }
            }}
            disabled={visible.length === 0 || pdfBusy}
            data-testid="ledger-export-pdf"
          >
            <FileText size={16} aria-hidden="true" />
            <span>{pdfBusy ? 'PDF …' : 'PDF'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setDialog({ mode: 'create', entry: null })}
            data-testid="ledger-add"
          >
            <Plus size={16} aria-hidden="true" />
            <span>Neue Buchung</span>
          </button>
        </div>
      </div>

      <div className="ledger-filters" data-testid="ledger-filters">
        <label className="ledger-filter">
          <span>Art</span>
          <select
            value={filters.type}
            onChange={setFilter('type')}
            data-testid="ledger-filter-type"
          >
            <option value="all">Alle</option>
            <option value="income">Einnahmen</option>
            <option value="expense">Ausgaben</option>
          </select>
        </label>
        <label className="ledger-filter">
          <span>Datum von</span>
          <input
            type="date"
            value={filters.dateFrom}
            max={filters.dateTo || undefined}
            onChange={setFilter('dateFrom')}
            data-testid="ledger-filter-date-from"
          />
        </label>
        <label className="ledger-filter">
          <span>Datum bis</span>
          <input
            type="date"
            value={filters.dateTo}
            min={filters.dateFrom || undefined}
            onChange={setFilter('dateTo')}
            data-testid="ledger-filter-date-to"
          />
        </label>
        <label className="ledger-filter">
          <span>Betrag ab (€)</span>
          <input
            type="text"
            inputMode="decimal"
            placeholder="0,00"
            value={filters.amountMin}
            onChange={setFilter('amountMin')}
            data-testid="ledger-filter-amount-min"
          />
        </label>
        <label className="ledger-filter">
          <span>Betrag bis (€)</span>
          <input
            type="text"
            inputMode="decimal"
            placeholder="0,00"
            value={filters.amountMax}
            onChange={setFilter('amountMax')}
            data-testid="ledger-filter-amount-max"
          />
        </label>
        <label className="ledger-filter">
          <span>Angelegt von</span>
          <select
            value={filters.creator}
            onChange={setFilter('creator')}
            data-testid="ledger-filter-creator"
          >
            <option value="all">Alle</option>
            {creators.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label} · {c.count}
              </option>
            ))}
          </select>
        </label>
        <label className="ledger-filter">
          <span>Kategorie</span>
          <select
            value={filters.category}
            onChange={setFilter('category')}
            data-testid="ledger-filter-category"
          >
            <option value="all">Alle</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="ledger-filter ledger-filter--search">
          <span>Suche</span>
          <input
            type="search"
            placeholder="Beschreibung, Notiz …"
            value={filters.search}
            onChange={setFilter('search')}
            data-testid="ledger-filter-search"
          />
        </label>
        {filtersActive && (
          <button
            type="button"
            className="btn btn-secondary ledger-filter-reset"
            onClick={() => setFilters(EMPTY_LEDGER_FILTERS)}
            data-testid="ledger-filter-reset"
          >
            <X size={16} aria-hidden="true" />
            <span>Filter zurücksetzen</span>
          </button>
        )}
      </div>

      <div className="ledger-tab-summary" data-testid="ledger-summary">
        <div className="ledger-tab-card">
          <span className="ledger-tab-card-label">Einnahmen</span>
          <strong className="ledger-tab-income" data-testid="ledger-total-income">
            {formatEuro(totals.income)}
          </strong>
        </div>
        <div className="ledger-tab-card">
          <span className="ledger-tab-card-label">Ausgaben</span>
          <strong className="ledger-tab-expense" data-testid="ledger-total-expense">
            {formatEuro(totals.expense)}
          </strong>
        </div>
        <div className="ledger-tab-card">
          <span className="ledger-tab-card-label">Saldo</span>
          <strong
            className={totals.balance < 0 ? 'ledger-tab-expense' : 'ledger-tab-income'}
            data-testid="ledger-total-balance"
          >
            {formatEuro(totals.balance)}
          </strong>
        </div>
      </div>
      <p className="ledger-tab-count" data-testid="ledger-count">
        {visible.length} {visible.length === 1 ? 'Buchung' : 'Buchungen'}
        {filtersActive ? ' (gefiltert)' : ''}
        {settledCount > 0 ? ` · ${settledCount} erledigt (nicht in den Summen)` : ''}
      </p>
      {Object.entries(totals.other).map(([currency, balance]) => (
        <p key={currency} className="ledger-tab-other" data-testid={`ledger-other-${currency}`}>
          Nicht in den Summen enthalten: {formatLedgerAmount({ amount: balance, currency })} (
          {currency}-Spenden)
        </p>
      ))}

      {(error || actionError) && (
        <div className="ledger-tab-error" role="alert" data-testid="ledger-error">
          <AlertTriangle size={16} aria-hidden="true" /> {actionError ?? error}
        </div>
      )}

      {loading ? (
        <div className="loading-spinner"></div>
      ) : visible.length === 0 ? (
        <div className="ledger-tab-empty" data-testid="ledger-empty">
          <Wallet size={28} aria-hidden="true" />
          <h2>{filtersActive ? 'Keine Buchungen für diesen Filter' : 'Noch keine Buchungen'}</h2>
          <p>
            {filtersActive
              ? 'Ändere oder setze die Filter zurück.'
              : 'Spenden über Mollie erscheinen hier automatisch. Spesen trägst du selbst ein.'}
          </p>
        </div>
      ) : (
        <ul className="ledger-tab-list">
          {visible.map((entry) => (
            <li
              key={entry.id}
              className={`ledger-row${isLedgerSettled(entry) ? ' ledger-row--settled' : ''}`}
              data-testid={`ledger-row-${entry.id}`}
            >
              <div className="ledger-row-info">
                <span className="ledger-row-title">{entry.description}</span>
                <span className="ledger-row-meta">
                  {formatLedgerDate(entry.date)}
                  {entry.category ? ` · ${entry.category}` : ''}
                  {entry.source === 'mollie' ? ' · Mollie' : ''}
                </span>
                <span className="ledger-row-meta" data-testid={`ledger-creator-${entry.id}`}>
                  {formatLedgerCreator(entry)}
                </span>
                {entry.type === 'expense' && entry.source !== 'mollie' && (
                  <label className="ledger-row-settled">
                    <input
                      type="checkbox"
                      checked={entry.settled === true}
                      onChange={(e) => handleSettled(entry, e.target.checked)}
                      data-testid={`ledger-settled-${entry.id}`}
                    />
                    <span>Erledigt (z. B. Spesen zurückbezahlt)</span>
                  </label>
                )}
                {entry.attachments?.length > 0 && (
                  <span className="ledger-row-attachments">
                    {entry.attachments.map((a) => (
                      <LedgerAttachmentLink key={a.path} attachment={a} />
                    ))}
                  </span>
                )}
              </div>
              <span
                className={`ledger-row-amount ${entry.type === 'income' ? 'ledger-tab-income' : 'ledger-tab-expense'}`}
              >
                {entry.type === 'income' ? '+' : '−'}
                {formatLedgerAmount(entry)}
              </span>
              <div className="ledger-row-buttons">
                <button
                  type="button"
                  className="ledger-row-action"
                  onClick={() => setDialog({ mode: 'edit', entry })}
                  aria-label={`${entry.description} bearbeiten`}
                  data-testid={`ledger-edit-${entry.id}`}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="ledger-row-action"
                  onClick={() => setPendingDelete(entry)}
                  aria-label={`${entry.description} löschen`}
                  data-testid={`ledger-delete-${entry.id}`}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <LedgerEditDialog
        open={Boolean(dialog)}
        mode={dialog?.mode}
        entry={dialog?.entry}
        categories={categories}
        onSave={handleSave}
        onClose={() => setDialog(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        title="Buchung löschen?"
        confirmLabel="Löschen"
        danger
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      >
        <p>
          „{pendingDelete?.description}“ ({pendingDelete ? formatLedgerAmount(pendingDelete) : ''})
          wird endgültig gelöscht.
        </p>
      </ConfirmDialog>
    </div>
  );
}
