# Release notes ("Was ist neu?")

> Read this when you touch the admin tab "Was ist neu?" (`?tab=releasenotes`), `release_notes/*`,
> `functions/src/releaseNotes*.ts` or the weekly routine `.claude/skills/release-notes/SKILL.md`.

Every Friday at 15:00 Europe/Vienna a scheduled Claude routine writes a short, non-technical
report of what went live on the site and what was finished or archived on the Trello board. It
posts the report as JSON to an HTTP function; the function stores it and mails it to the
Super-Admins. The routine prompt (sources, wording, JSON format) is
`.claude/skills/release-notes/SKILL.md`.

## Pieces

| What                                     | Where                                                                                                                |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Routine prompt                           | `.claude/skills/release-notes/SKILL.md`                                                                              |
| Endpoint `ingestReleaseNote`             | `functions/src/releaseNotes.ts` (onRequest, `europe-west3`)                                                          |
| Validation, secrets filter, mails, weeks | `functions/src/releaseNotesLogic.ts` (pure, no Firebase)                                                             |
| Data                                     | `release_notes/{weekId}`, e.g. `2026-W50`                                                                            |
| Tab                                      | `src/components/ReleaseNotesTab.jsx`, `src/hooks/useReleaseNotes.js`, `src/utils/releaseNotes.js`                    |
| Tests                                    | `tests/lib/releaseNotes.spec.ts`, `tests/components/ReleaseNotesTab.spec.tsx`, `tests/rules/revisions.rules.spec.ts` |

## Endpoint

`https://europe-west3-spirieventsvbg.cloudfunctions.net/ingestReleaseNote`, every call with
`Authorization: Bearer <RELEASE_NOTES_TOKEN>` (secret, compared in constant time; 401 otherwise).

- `GET` -> `{ hasAny, latestWeekId }`. The one-time look back runs only while `hasAny` is false.
- `POST { mode: 'weekly', report }` -> creates `release_notes/{weekId}` and mails it. A second
  POST for the same week is `409 already-exists` (no second mail).
- `POST { mode: 'backfill', reports: [...], overview }` -> creates up to 12 weeks marked
  `backfilled: true`, no mail per week, one mail "Release Notes: Rückblick auf die letzten
  2 Monate". Refused with `409` as soon as any report exists.

Validation (`validateIngestRequest`): `weekEnding` must be a Friday (`YYYY-MM-DD`, not in the
future; a weekly report without it takes this week's Friday), `group` from the whitelist
(`RELEASE_NOTE_GROUPS`), lengths in `LIMITS`, `trelloUrl` only `https://trello.com/c/...`. Every
text goes through `redactSecrets`: e-mail addresses, keys/tokens (`Bearer`, known prefixes, JWTs,
long random strings), `Passwort: ...`, IPv4 addresses and links other than trello.com /
thetribe.at are replaced; the response reports the count as `redactions`.

## Week and period

`weekId` is the ISO week of the Friday the period ends on. The period runs from the Friday before,
15:00 Vienna, to that Friday 15:00 Vienna (`reportPeriod`); across the change to or from summer
time it is 167 or 169 hours long. `currentWeekEnding(now)` gives the Friday of the report due at
`now` and accepts a run up to one hour early.

## Document `release_notes/{weekId}`

`weekId`, `weekEnding`, `periodStart`, `periodEnd` (Timestamps), `summary`, `items[]`
(`group`, `title`, `details { was, wo, tun }`, optional `trelloUrl`), `empty`, `backfilled`,
`mail { sentTo[], failed[{ email, error }], dryRun? }`, `createdAt`. Super-Admins read, nobody
writes from the client (`firestore.rules`, like `moderation_log`).

## Mail

Recipients: `getAdminEmails()` (every Super-Admin in `admin_users`, region moderators excluded),
resolved on every send, so nobody is hard-coded. Sent through Mailgun one address at a time
(`sendToEach`): a failure is kept in `mail.failed` and the others still get the mail; the tab shows
the failed addresses of the newest report on top. `MAILGUN_DRY_RUN` skips the send and stores
`mail.dryRun: true`. Subject "Was ist neu? – Woche vom 4.12.2026 bis 11.12.2026", body: summary,
one line per change, "Alle Details findest du hier: <site>/admin?tab=releasenotes" (staging links
to the staging site, `projectSiteOrigin`).

## Tab

Verwaltung -> "Dashboard & Einstellungen" -> "Was ist neu?", Super-Admins only (`ADMIN_TABS`,
not in the moderator list). React builds `<details>`/`<summary>` from the JSON; no HTML from the
database is rendered. Newest report on top, badge "Nachträglich erstellt" for the look back, an
empty week shows "Diese Woche gab es keine Änderungen.".

## Manual steps (once)

1. Create the token and store it as a secret **before** the branch reaches `main` (the deploy of a
   function whose secret does not exist fails):
   `openssl rand -hex 32 | firebase functions:secrets:set RELEASE_NOTES_TOKEN --data-file=- --project spirieventsvbg`
2. Deploy: merging to `main` deploys rules and functions through `deploy.yml` (backend files
   changed). By hand: `firebase deploy --only firestore:rules,functions:ingestReleaseNote --project spirieventsvbg`.
3. Set up the scheduled routine (Claude Code `/schedule`, cron `0 15 * * 5` Europe/Vienna) with
   the skill `release-notes`, the environment variables `RELEASE_NOTES_URL` and
   `RELEASE_NOTES_TOKEN`, GitHub read access (`gh`) and the Trello connector.
4. Check the first run: tab "Was ist neu?" shows the reports, Mailgun logs show one mail per
   Super-Admin (`docs/email-testing-protocol.md`).
