# Finanzen (Buchhaltung)

Admin-Tab „Finanzen“, Collection `ledger`, nur Super-Admins.

- Buchung: Art (Einnahme/Ausgabe), Datum, Betrag, Beschreibung, Kategorie, Notiz (Freitext), Belege.
- Mollie-Spenden werden automatisch als Einnahme angelegt (`source: 'mollie'`).
- **Ersteller:** Jede Buchung zeigt read-only „Angelegt von <Name> am <Datum>" (Liste + Bearbeiten-Dialog).
  - Manuelle Buchungen speichern `createdBy` (uid), `createdByName`, `createdByEmail` (falls vorhanden; wird in der Anzeige bevorzugt) und `createdAt` beim Anlegen.
  - Diese Felder sind per Firestore-Rules nicht änderbar.
  - Mollie-Buchungen: „Mollie (automatisch)". Ältere Buchungen ohne Namen: „Admin".

## Filter

Über der Summe: Art, Datum von/bis, Betrag ab/bis, Angelegt von, Kategorie und Suche (Beschreibung,
Notiz, Kategorie), alle mit UND verknüpft, zusätzlich zum Jahr. „Angelegt von" filtert auf die
gespeicherte `createdBy`-uid (Anzeige: E-Mail oder Name + Anfang der uid, mit Anzahl); dazu „Mollie
(automatisch)" und „Ohne Angabe" für ältere Buchungen ohne uid. Summen, Anzahl und CSV-Export gelten
für die gefilterte Liste. Logik: `filterLedger`, `ledgerCreatorOptions` in `src/utils/ledger.js`.

- **PDF-Export:** Button "PDF" neben CSV (`src/utils/ledgerPdf.js`, jsPDF + autotable, erst beim Klick geladen): Kopf mit aktiven Filtern, Summen, Tabelle (älteste zuerst), Seitenzahlen. Gilt für die gefilterte Liste.
- **Erledigt:** Ausgaben (nicht Mollie) haben eine Checkbox „Erledigt“ (Feld `settled`, z. B. privat ausgelegte Spesen, die zurückbezahlt wurden). Erledigte Ausgaben bleiben in der Liste (durchgestrichen), zählen aber nicht mehr in Ausgaben/Saldo (`isLedgerSettled`, `ledgerTotals`). CSV hat die Spalte „Erledigt“, das PDF markiert sie.
