# "Ansicht als …" (Super-Admin support view of a member)

Read this when you touch `/admin/ansicht/:uid`, `ViewAsMemberPage`, `useViewAs` /
`useAdminIdentity`, the `readOnly` paths in the AdminPage tabs, or `adminGetMemberView`.

Trello "Sicht des Users zeigen" (6b17ec23). A Super-Admin opens Verwaltung -> Mitglieder -> eye
icon "Ansicht als" and sees the Verwaltung of that member, read only, plus profile, favourites
and Postfach metadata. Regions-Moderator:innen do not get it (button, route and callable).

## No identity switch

The Super-Admin stays signed in as herself (no custom token, no impersonation). The page
`src/pages/ViewAsMemberPage.jsx` puts `ViewAsContext` (`src/hooks/useViewAs.js`,
`{ uid, role, regionIds, displayName, readOnly: true }`) around `AdminPage`. Everything in that
tree that reads "my" data uses **`useAdminIdentity()`** instead of `useAuth()`: inside the view it
returns the member (`user: { uid }`, her role and regions), outside it is exactly `useAuth()`.

Switched to `useAdminIdentity`: `AdminPage`, `EventList`, `DraftsTab`, `TrashTab`,
`useEventsWithMessages` (so `MessagesTab` and the unread badge), `useTrashedEvents(Count)`,
`useReviewVisibility`. **When you add a tab or hook to the AdminPage tree that reads the
signed-in person's data, use `useAdminIdentity` too**, or the view silently shows the
Super-Admin's own data.

The member's events are read with the Super-Admin's normal Firestore rights (she reads all
events and their review messages anyway). The rules are unchanged: there is no admin read on
`users/*`, `favorites` or `dm_*`; that data comes only through the callable.

## Read only

- Tabs: `allowedAdminTabs(getStaffAccess(member.role, member.regionIds))`. Only `events`,
  `drafts`, `messages`, `trash` (`VIEW_AS_PANELS` in `AdminPage.jsx`) render; other tabs of her
  role (e.g. Review for a moderator) show a note, because they would show the Super-Admin's
  own tools.
- Hidden: "Neues Event", every action button of `EventAdminListRow` (only "Ansehen" stays),
  restore / delete in the trash, the banners about the signed-in account
  (e-mail verification, claimable events, status mismatch).
- Guards: `useEvents` wraps every mutation with `assertWritable` (throws
  `READ_ONLY_MESSAGE`); `TrashTab` does the same for its direct writes.
- Not read inside the view: the viewer's review dot (and its `markSeen` write), feedback, team
  notes.
- "Ansehen" and the favourite links open normal public pages and thereby leave the view.

## Callable `adminGetMemberView` (`functions/src/adminMembers.ts`, logic in `memberView.ts`)

Super-Admin only (`assertSuperAdmin`), App Check like every callable (`docs/app-check.md`),
`europe-west3`. Input `{ uid }`. Writes a `moderation_log` entry **first** (action
`member_view`, member name in `eventTitle`, uid in `ownerUid`, no `eventId`/`regionId`); if that
fails, nothing is returned. Returns:

- `profile`: whitelisted (`pickMemberProfile`): name, username, e-mail + verified, sign-up / last
  sign-in, directory fields, website, contact, social media, notification switches. Not:
  `placeSelection`, saved venues, event form memory.
- `staff`: `{ role, regionIds }` of the member (drives the tabs).
- `favorites`: ids with title / date / slug of the event (or "gone").
- `mailbox`: `buildMailboxMetadata`: number of conversations, unread count and per conversation
  partner name, time of the last message, unread yes/no. **Never message text**: the query
  `select()`s only `participants, lastMessageAt, lastMessageBy, readAt`, and the result is built
  field by field (`tests/lib/memberView.spec.ts` proves no text leaks).

The "Protokoll" tab shows the entries as "Ansicht als Mitglied" ("Mitglied: <Name>"). Fun Facts
skip them (no `eventId`); only their `totalEntries` counts them.

## Privacy

Datenschutzerklärung, section 3 (berechtigte Interessen, "Hilfe bei Fragen und Problemen") and
section 15 (Postfach). Members are not notified individually.

## Tests

`tests/lib/memberView.spec.ts` (metadata without text, profile whitelist, handler: only
Super-Admins, log first), `tests/components/ViewAsMember.spec.tsx` (banner, details, row
without actions), `AdminPage.spec.tsx` ("Ansicht als" block), `useEvents.spec.ts` (writes
refused), `MembersTab.spec.tsx` (button only for Super-Admins).
