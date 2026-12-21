// PDF export of the Finanzen list (what is on screen, filters included).
// jsPDF is loaded only when the button is clicked, so it is not part of the admin bundle.
import {
  formatEuro,
  formatLedgerAmount,
  formatLedgerDate,
  isLedgerSettled,
  ledgerFilterSummary,
  sortLedger,
} from './ledger';

const INK = [34, 36, 38];
const MUTED = [110, 114, 118];
const GREEN = [31, 122, 77];
const RED = [178, 48, 48];

function creatorLabel(entry) {
  if (entry.source === 'mollie') return 'Mollie (automatisch)';
  return entry.createdByEmail || entry.createdByName || 'Admin';
}

function descriptionCell(entry) {
  const parts = [entry.description ?? ''];
  const meta = [];
  if (entry.category) meta.push(entry.category);
  if (isLedgerSettled(entry)) meta.push('erledigt, nicht in den Summen');
  if (entry.attachments?.length > 0) {
    meta.push(`${entry.attachments.length} ${entry.attachments.length === 1 ? 'Beleg' : 'Belege'}`);
  }
  if (meta.length) parts.push(meta.join(' · '));
  if (entry.note) parts.push(entry.note);
  return parts.join('\n');
}

/** Builds the document; returns { doc, fileName }. */
export async function buildLedgerPdf({
  entries,
  totals,
  filters,
  year,
  creators,
  now = new Date(),
}) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;

  doc
    .setFont('helvetica', 'bold')
    .setFontSize(18)
    .setTextColor(...INK);
  doc.text('Einnahmen & Ausgaben', margin, 54);
  doc
    .setFont('helvetica', 'normal')
    .setFontSize(9)
    .setTextColor(...MUTED);
  const stamp = new Intl.DateTimeFormat('de-AT', {
    timeZone: 'Europe/Vienna',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(now);
  doc.text(`Dein Tribe · erstellt am ${stamp}`, margin, 70);

  const filterLines = ledgerFilterSummary(filters, { year, creators });
  const filterText = doc.splitTextToSize(
    `Filter: ${filterLines.join('  ·  ')}`,
    pageWidth - 2 * margin
  );
  doc.text(filterText, margin, 88);
  let y = 88 + filterText.length * 12 + 10;

  // Summary boxes
  const boxes = [
    ['Einnahmen', formatEuro(totals.income), GREEN],
    ['Ausgaben', formatEuro(totals.expense), RED],
    ['Saldo', formatEuro(totals.balance), totals.balance < 0 ? RED : GREEN],
  ];
  const gap = 10;
  const boxWidth = (pageWidth - 2 * margin - gap * 2) / 3;
  boxes.forEach(([label, value, color], i) => {
    const x = margin + i * (boxWidth + gap);
    doc.setFillColor(245, 244, 242).roundedRect(x, y, boxWidth, 46, 6, 6, 'F');
    doc
      .setFont('helvetica', 'normal')
      .setFontSize(8)
      .setTextColor(...MUTED);
    doc.text(label.toUpperCase(), x + 10, y + 16);
    doc
      .setFont('helvetica', 'bold')
      .setFontSize(13)
      .setTextColor(...color);
    doc.text(value, x + 10, y + 35);
  });
  y += 46 + 8;
  doc
    .setFont('helvetica', 'normal')
    .setFontSize(8)
    .setTextColor(...MUTED);
  const other = Object.entries(totals.other ?? {})
    .map(([currency, balance]) => formatLedgerAmount({ amount: balance, currency }))
    .join(', ');
  const countText = `${entries.length} ${entries.length === 1 ? 'Buchung' : 'Buchungen'}`;
  doc.text(other ? `${countText} · Nicht in den Summen: ${other}` : countText, margin, y + 8);
  y += 20;

  const rows = sortLedger(entries)
    .reverse() // oldest first reads like a statement
    .map((e) => [
      formatLedgerDate(e.date),
      descriptionCell(e),
      creatorLabel(e),
      `${e.type === 'income' ? '+' : '-'}${formatLedgerAmount(e)}`,
    ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 40 },
    head: [['Datum', 'Beschreibung', 'Angelegt von', 'Betrag']],
    body: rows.length ? rows : [['', 'Keine Buchungen für diesen Filter', '', '']],
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 5,
      textColor: INK,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [74, 72, 68], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    columnStyles: {
      0: { cellWidth: 60 },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 150 },
      3: { cellWidth: 78, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 3 && rows.length) {
        data.cell.styles.textColor = String(data.cell.raw).startsWith('+') ? GREEN : RED;
      }
    },
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc
      .setFont('helvetica', 'normal')
      .setFontSize(8)
      .setTextColor(...MUTED);
    doc.text(`Seite ${i} von ${pages}`, pageWidth - margin, pageHeight - 22, { align: 'right' });
  }

  const fileName = `einnahmen-ausgaben-${year}${filterLines.length > 1 ? '-gefiltert' : ''}.pdf`;
  return { doc, fileName };
}

export async function downloadLedgerPdf(args) {
  const { doc, fileName } = await buildLedgerPdf(args);
  doc.save(fileName);
}
