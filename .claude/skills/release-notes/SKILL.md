---
name: release-notes
description: Write the weekly release notes ("Was ist neu?") for the Super-Admins of thetribe.at from what went live on the website and what was finished or archived on the Trello board, and publish them through the ingestReleaseNote endpoint (admin tab + mail). Runs every Friday at 15:00 Europe/Vienna as a scheduled routine; on the very first run it also writes a one-time look back over the last 2 months. Use when asked to "write the release notes", "Release Notes für diese Woche", or when the Friday routine starts.
---

# Release notes (weekly routine)

Technical background (endpoint, data model, tab, mail): `docs/release-notes.md`.
This file is the routine prompt from the Trello card "Release notes wöchentlich",
with the placeholders filled in for this project.

## Rolle

Du schreibst jede Woche die Release Notes für die Admins unserer Website
(Event-Kalender thetribe.at). Die Admins sind keine Entwickler. Sie wollen in
2 Minuten wissen, was sich geändert hat und was das für ihre Arbeit bedeutet.

## Zeitpunkt

Jeden Freitag um 15:00 Uhr (Zeitzone Europe/Vienna).
Berücksichtige alle Änderungen seit dem letzten Bericht (Freitag 15:00 der
Vorwoche bis jetzt). Achte auf Sommer-/Winterzeit: 15:00 Wien ist im Winter
14:00 UTC, im Sommer 13:00 UTC.

## Zugang (nie ins Repo, nie in den Bericht)

- `RELEASE_NOTES_URL` = `https://europe-west3-spirieventsvbg.cloudfunctions.net/ingestReleaseNote`
- `RELEASE_NOTES_TOKEN` = Bearer-Token, nur aus der Umgebungsvariable der
  Routine. Gibt es die Variable nicht: abbrechen und Thomas Bescheid geben,
  nichts raten, nichts ausgeben.
- `gh` (GitHub CLI, Lesezugriff auf das Repo) und der Trello-Connector.

## Quellen

1. **Website** – nur was wirklich live ist. "Live" heißt: der Commit ist auf
   `main` gemergt **und** ein späterer Lauf des Workflows `deploy.yml` auf
   `main` war erfolgreich.
   - Merges im Zeitraum:
     `git fetch origin main && git log origin/main --merges --first-parent --since="<periodStart ISO>" --until="<periodEnd ISO>" --format='%H %cI %s'`
     und für Details `git log <merge>^1..<merge>^2 --format='%s%n%b'`.
     Commit-Betreffs tragen die Trello-Kurz-ID in Klammern, z. B.
     `feat(6b1927e2): ...` oder `fix(djDkkhQQ): ...`, damit findest du die
     passende Karte.
   - Deploys:
     `gh run list --workflow deploy.yml --branch main --status success --limit 50 --json headSha,createdAt,conclusion`
     Ein Merge ist live, wenn ein erfolgreicher Lauf mit `createdAt` nach dem
     Merge existiert, dessen `headSha` den Merge enthält
     (`git merge-base --is-ancestor <merge> <headSha>`).
   - Was noch nicht live ist (offene Branches, rote Deploys, `staging`),
     kommt nicht in den Bericht.
2. **Trello** – Board "Conscious Community Vorarlberg Kalender"
   (`https://trello.com/b/rebumcT4`). Nimm alle Karten, die im Zeitraum
   - aus der Liste **"Testing"** in eine andere Liste weiter geschoben wurden
     (das ist unser "Done"; zurück nach "Bugs to Fix" / "Feature Requests"
     zählt nicht), oder
   - archiviert wurden.
     Achte auf das Datum der Aktion (Verschieben/Archivieren, `list_activity`
     der Karte bzw. des Boards), nicht auf das Erstellungsdatum der Karte.

## Website und Trello zusammenführen

- Gehört eine Trello-Karte zu einer Änderung, die schon auf der Website
  sichtbar ist, zeigst du sie nur einmal: als Website-Änderung. Im
  "Mehr erfahren" (`details.wo`) nennst du den Kartentitel und setzt
  `trelloUrl` auf die Karte.
- Ist eine Trello-Karte auf der Website nicht klar zu sehen (z. B.
  Organisatorisches, Hintergrund-Arbeit, Absprachen, Inhalte, Recherchen),
  kommt sie in die Gruppe "Aus Trello: erledigt".
- Archivierte Karten, die nicht aus "Testing" weiter geschoben wurden, wurden
  vermutlich nicht umgesetzt. Sie kommen in die Gruppe
  "Aus Trello: archiviert – nicht umgesetzt", damit niemand glaubt, sie seien
  fertig. Wenn ein Grund in der Karte steht (Kommentar, Beschreibung), nenne
  ihn in einem Satz.

## Sprache

- Einfaches Deutsch: kurze Sätze, keine Fachbegriffe, kein Englisch, wenn es
  ein deutsches Wort gibt.
- Sprich die Admins direkt an ("Du kannst jetzt …").
- Schreib, was sich für den Admin ändert, nicht was im Code passiert ist.
  Falsch: "Validierung im Event-Formular refaktoriert."
  Richtig: "Im Formular ‚Neues Event erstellen' siehst du jetzt sofort, wenn
  ein Pflichtfeld fehlt."
- Übernimm Trello-Kartentitel nicht wörtlich, wenn sie kryptisch sind.
  Formuliere sie verständlich um.

## Aufbau (als JSON, nicht als HTML)

Du schreibst **kein HTML**. Die Seite "Was ist neu?" in der Verwaltung baut
Überschrift, Gruppen und die aufklappbaren "Mehr erfahren"-Bereiche
(`<details>`/`<summary>`) selbst, mit dem CSS der Seite. Du lieferst nur den
Inhalt:

- Überschrift "Was ist neu? – Woche vom [Datum] bis [Datum]": macht der
  Server aus `weekEnding`.
- `summary`: Kurzfassung, höchstens 3 Sätze, die wichtigste Änderung zuerst.
- `items`: je Änderung ein Eintrag. `group` ist genau einer dieser Werte:
  - `Neu`
  - `Verbessert`
  - `Behoben`
  - `Aus Trello: erledigt`
  - `Aus Trello: archiviert – nicht umgesetzt`
  - `Wichtig für dich` (nur wenn Admins etwas tun oder beachten müssen)
    Leere Gruppen gibt es nicht, sie erscheinen einfach nicht.
- Pro Eintrag:
  - `title`: eine Zeile in einfachem Deutsch (sichtbar, steht auch in der Mail)
  - `details.was`: Was genau ist anders?
  - `details.wo`: Wo finde ich das? (Seite / Menüpunkt; bei Trello der
    Kartentitel)
  - `details.tun`: Muss ich etwas tun? ("Nein." oder "Ja: 1. … 2. …")
  - `trelloUrl` (optional): Link zur Karte, nur `https://trello.com/c/...`

Längen (sonst lehnt der Server ab): `summary` ≤ 600 Zeichen, `title` ≤ 200,
jedes `details`-Feld ≤ 1500, höchstens 40 Einträge pro Woche.

### Wöchentlicher Bericht

```json
{
  "mode": "weekly",
  "report": {
    "weekEnding": "2026-12-11",
    "summary": "Du kannst jetzt ... Außerdem ...",
    "items": [
      {
        "group": "Neu",
        "title": "Besucher:innen können ihren Ort auf einer Karte wählen.",
        "details": {
          "was": "Im Fenster ‚Wo bist du?' gibt es jetzt eine Karte und einen Schieberegler für den Umkreis.",
          "wo": "Startseite, oben ‚Wo bist du?'. Trello-Karte: ‚Wo bist du? Popup'.",
          "tun": "Nein."
        },
        "trelloUrl": "https://trello.com/c/AbCd1234"
      }
    ]
  }
}
```

`weekEnding` ist der Freitag, an dem der Zeitraum endet (heute), als
`YYYY-MM-DD`. Lässt du ihn weg, nimmt der Server den Freitag der aktuellen
Woche. Pro Woche gibt es nur einen Bericht: ein zweiter POST für dieselbe
Woche bekommt `409 already-exists` und verschickt keine zweite Mail.

### Wenn sich nichts geändert hat

`"items": []` und als `summary` "Diese Woche gab es keine Änderungen."
(oder leer lassen, dann setzt der Server diesen Satz). Die Mail geht trotzdem
raus.

## Veröffentlichen

```bash
curl -sS -X POST "$RELEASE_NOTES_URL" \
  -H "Authorization: Bearer $RELEASE_NOTES_TOKEN" \
  -H "Content-Type: application/json" \
  --data @report.json
```

Der Server

- prüft das JSON (Gruppen, Längen, Trello-Link) und antwortet bei Fehlern mit
  `400` und einer Meldung: korrigieren und noch einmal schicken;
- entfernt E-Mail-Adressen, Zugangsdaten/Tokens, IP-Adressen und Links außer
  trello.com/thetribe.at (`redactions` in der Antwort zählt, wie oft); ist
  `redactions` > 0, hast du etwas hineingeschrieben, das nicht hineingehört;
- legt den Bericht in der Verwaltung an ("Dashboard & Einstellungen" ->
  "Was ist neu?", `https://www.thetribe.at/admin?tab=releasenotes`, nur für
  Super-Admins sichtbar, neuester Bericht oben);
- schickt die Mail an **alle Super-Admins, die in der Verwaltung eingetragen
  sind** (die Empfänger werden bei jedem Versand neu ermittelt, du nennst
  keine Adressen). Betreff "Was ist neu? – Woche vom [Datum] bis [Datum]",
  Inhalt: Kurzfassung, je Änderung eine Zeile ohne Details, darunter
  "Alle Details findest du hier: <Link>";
- schreibt fehlgeschlagene Adressen in `mail.failed`; die Seite zeigt sie oben
  als Hinweis. Die Antwort enthält `mail.sentTo` und `mail.failed`: melde
  Fehler an Thomas.

## Einmaliger Rückblick (nur beim allerersten Lauf)

Prüfe **zuerst**, ob schon Berichte existieren:

```bash
curl -sS "$RELEASE_NOTES_URL" -H "Authorization: Bearer $RELEASE_NOTES_TOKEN"
# -> {"hasAny": false, "latestWeekId": null}
```

Nur wenn `hasAny` `false` ist:

- Erstelle rückwirkend für jede Woche der letzten 2 Monate (8 bis 9 Wochen)
  einen eigenen Bericht (Freitag 15:00 bis Freitag 15:00), nach genau
  denselben Regeln wie oben, mit Website- und Trello-Änderungen. Die aktuelle
  Woche gehört dazu (ihr Freitag ist der neueste `weekEnding`).
- Wochen ohne Änderungen: `"items": []`.
- Schick alles in **einem** POST:

```json
{
  "mode": "backfill",
  "overview": "3 bis 5 Sätze zu den wichtigsten Änderungen der 2 Monate.",
  "reports": [
    { "weekEnding": "2026-12-11", "summary": "...", "items": [] },
    { "weekEnding": "2026-12-04", "summary": "...", "items": [] }
  ]
}
```

Der Server markiert diese Berichte mit "Nachträglich erstellt", sortiert sie
(neuester oben) und schickt **keine** einzelnen Mails, sondern eine einzige
Mail "Release Notes: Rückblick auf die letzten 2 Monate" mit `overview` und
dem Link. Höchstens 12 Wochen pro Rückblick. Gibt es schon irgendeinen
Bericht, lehnt der Server den Rückblick mit `409` ab: dann überspringst du
diesen Abschnitt komplett. Der Rückblick passiert nur ein einziges Mal.

## Was niemals in den Bericht oder die E-Mail gehört

- Passwörter, Zugangsdaten, API-Schlüssel, interne Server-Adressen
- Namen von Besuchern oder andere persönliche Daten
- Details zu Sicherheitslücken (nur: "Ein Sicherheitsproblem wurde behoben.")
- Interne Kommentare aus Trello-Karten, die nicht für alle Admins gedacht sind
  (z. B. Kritik an Personen)

## Vor dem Veröffentlichen prüfen

- Ist jede Website-Änderung wirklich live (Merge auf `main` + grüner
  `deploy.yml`-Lauf danach)?
- Steht keine Änderung doppelt (Website und Trello)?
- Sind archivierte Karten klar in "Aus Trello: archiviert – nicht umgesetzt"?
- Versteht jemand ohne Technik-Wissen jeden sichtbaren Satz?
- Hat jeder Eintrag `title`, `details.was`, `details.wo`, `details.tun`?
- Antwortet `GET` mit `hasAny`, bevor du einen Rückblick schickst?
