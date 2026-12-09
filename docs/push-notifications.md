# Push notifications (PWA, event review, Postfach and chat)

> Read this when you touch Web Push: `public/push-sw.js`, `src/lib/pushMessaging.js`, the push
> part of `NotificationPreferencesCard.jsx`, `functions/src/push.ts` / `pushRouting.ts`, the push
> step in `chat.ts`, or `pushTokens`.

Web Push via Firebase Cloud Messaging (FCM) for the event review (Trello 6afe0f78) and for the
Postfach, @mentions and the Event Chat of one's own events (Trello 6b06b9d4). Not for every
Lagerfeuer message, favourites or campaigns. E-mail stays the reliable channel and is unchanged.

## The VAPID key switches it on

Everything hangs on the build variable `VITE_FIREBASE_VAPID_KEY` (production) /
`STAGING_VITE_FIREBASE_VAPID_KEY` (staging); both are set in GitHub since 2026-11-19. If a build ever
has it empty: no push part in the profile, no permission prompt, no token, the Messaging SDK is never
loaded (`pushSupportState` returns `'disabled'`, `PushTokenRefresh` does nothing). The functions still
run their push step, but nobody has a token or an opt-in, so nothing is sent.

## How it is built

| Part                                                                                   | Where                                                                      |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `push` + `notificationclick` handlers (no Firebase SDK, data-only payload)             | `public/push-sw.js`, pulled into the Workbox SW by `workbox.importScripts` |
| Support state, permission (only on click), token, refresh on app start, logout cleanup | `src/lib/pushMessaging.js`, `usePushDevice`, `PushTokenRefresh`, `useAuth` |
| Profile switch + topics                                                                | `NotificationPreferencesCard.jsx`                                          |
| Who gets what (pure, Vitest)                                                           | `functions/src/pushRouting.ts`                                             |
| Sending, dead-token cleanup                                                            | `functions/src/push.ts`                                                    |
| Hooks into the mail triggers / the edit alert                                          | `notifications.ts`, `eventRevisionTrigger.ts`                              |
| Hooks into the chat mail and mention triggers                                          | `chat.ts` (`mailDirectMessage`, `mailEventChatMessage`, `notifyMentions`)  |

There is one service worker (vite-plugin-pwa, `autoUpdate`), no `firebase-messaging-sw.js`.
`getToken` gets the existing registration (`serviceWorkerRegistration`). In `npm run dev` there
is no service worker, so push cannot be tried locally; use a build (`vite preview`) or staging.

**Data.** `users/{uid}/pushTokens/{sha256(token)}` = `{ token, platform, createdAt, lastSeenAt }`,
owner-only in the rules (`tests/rules/users-onboarding.rules.spec.ts`). The device remembers
"push on for this account" in `localStorage` (`tribe.pushDevice.<uid>` = the hash). Switching off,
logging out and deleting the account delete the token doc; FCM's "not registered" answers
delete it server-side. Topics on `users/{uid}` (`userPreferences.ts`, `useProfile.js`, rules
whitelist), shown in the push part of the profile on every device (they apply to all devices of
the account):

| Field                 | Profile label                       | Default | Shown when            |
| --------------------- | ----------------------------------- | ------- | --------------------- |
| `pushOnEventStatus`   | Meine Events                        | on      | always                |
| `pushOnDirectMessage` | Private Nachrichten                 | on      | Postfach open for you |
| `pushOnMention`       | Markierungen                        | on      | chat open for you     |
| `pushOnEventChat`     | Chat zu meinem Event                | on      | chat open for you     |
| `pushStaffReview`     | Review: Einreichungen und Antworten | off     | staff only            |

Member topics default to on because a push only ever reaches a device that was switched on
("Push auf diesem Gerät"); switching a device on no longer writes any topic. `pushOnReviewMessage`
(the former separate "Rückfrage" switch) is not read any more: "Meine Events" covers approval,
rejection and the team's question. The field stays allowed in the rules for old docs; no migration.

**Who gets what** (texts carry the event title and the sender's public name, never chat content):

| Event                                                        | Recipient                                       | Switch                | Limit                         |
| ------------------------------------------------------------ | ----------------------------------------------- | --------------------- | ----------------------------- |
| approved (`published` after pending/draft/trash)             | organizer (`createdBy`)                         | `pushOnEventStatus`   | -                             |
| rejected                                                     | organizer                                       | `pushOnEventStatus`   | -                             |
| team question in the review chat (`changes_requested`)       | organizer                                       | `pushOnEventStatus`   | -                             |
| new private message ("Neue Nachricht von <Name>")            | the other participant                           | `pushOnDirectMessage` | 1 per conversation / 5 min    |
| @mention in a Lagerfeuer or Event Chat                       | the mentioned person (bell notice written)      | `pushOnMention`       | none (tag per room)           |
| message in the Event Chat of an event                        | its organizer (`createdBy`)                     | `pushOnEventChat`     | 1 per event / 15 min          |
| submitted (new, or back from draft/trash to pending)         | Super-Admins + moderators of the event's region | `pushStaffReview`     | -                             |
| organizer edited a pending event "in Klärung"                | the responsible staff member only               | `pushStaffReview`     | 1 per event and person/15 min |
| organizer answered in the review chat (`authorRole: 'User'`) | the responsible staff member only               | `pushStaffReview`     | 1 per event and person/15 min |

Reused decisions: `decideEventStatusNotification`, `decideAdminMessageNotification`, and for the
chat `decideDmDelivery` / `decideEventChatDelivery` (`chatMailNotify.ts`: the mail decision without
the mail switch and without the address, so push and mail share flag, block, "keine
Privatnachrichten", muted author and deleted/disabled accounts; `decideDmMail` /
`decideEventChatMail` add the mail switch and the address). Mentions are pushed per person right
after the bell notice (`allowMentions` and the chat flag are checked there), not when the person
blocked the author, the author is muted or the account is disabled. Every Lagerfeuer message is
not pushed, only mentions. Not pushed either:
back to draft, deleted, edits of an approved event. Never the person who caused it
(`approvedBy` / `trashedBy` / message author). The push runs before and independent of the mail
(`sendPushPlan` never throws, also when Mailgun is not configured). The chat push lives in the
existing triggers `onDirectMessageMailNotify` / `onKerzenraumMailNotify` (names kept so a deploy
does not delete and recreate them) and `onLagerfeuerMention` / `onKerzenraumMention`; it runs
before the mail switch, the mail throttle and Mailgun.

**Rate limit and tags.** `PushPlan.throttle = { key, windowMs }`, marker
`push_throttle/{key}_{uid}` (staff: key = event id; Postfach: `dm-<threadId>`, 5 min; Event Chat:
`event-chat-<eventId>`, 15 min). Tags make a newer notice replace the older one on the device
(`dm-<threadId>`, `mention-<roomId>`, `event-chat-<eventId>` shared by the organizer push and
mentions in that room); the service worker sets `renotify`, so the replacement still alerts.

**App in front.** `push-sw.js` shows nothing while a window of the app is visible and focused
(the badges in the header already tell). Exception: Safari / iOS (WebKit) always show it, because
WebKit revokes the permission after pushes without a notification.

**Team pushes** do not depend on `ADMIN_EVENT_EMAILS_ENABLED` (still `false`) or Mailgun.
Region: `eventMailRegionId` + `moderatorUidsForRegion` (no `regionId` = Vorarlberg); the submitter
(`createdBy`) is left out. "Responsible" = `pickResponsibleStaff` (first staff message author, or
who sent it back to draft), still staff (`parseStaffRole`); the "every Super-Admin" fallback of the
in-app alert is not pushed, and a re-submission only sends "Neues Event eingereicht". Edits and
replies are rate-limited to one push per event and person in 15 minutes
(`push_throttle/{eventId}_{uid}`, server-only, carries `expireAt` for an optional TTL policy).

## Platforms

- **Android / Chrome, desktop browsers:** works with the page closed, after the permission.
- **iPhone / iPad:** only iOS/iPadOS **16.4+**, and only in the app added to the home screen
  (Safari: Teilen -> "Zum Home-Bildschirm"), opened from there. In a Safari tab there is no
  push; the profile says so (`'ios-tab'`). The permission prompt only appears after a tap.
- Blocked permission: the profile explains how to allow it again in the browser settings.

## Manual setup (once per project, by hand)

1. Firebase console -> project **spirieventsvbg** -> Project settings -> **Cloud Messaging** ->
   "Web configuration" / **Web Push certificates** -> **Generate key pair**. Copy the public key.
2. Same for **tribe-vbg-staging** (each project has its own key pair).
3. GitHub -> Settings -> Secrets and variables -> Actions -> **Variables**:
   `VITE_FIREBASE_VAPID_KEY` = production key, `STAGING_VITE_FIREBASE_VAPID_KEY` = staging key.
   (A public key, so a variable, not a secret; read by `deploy.yml` / `deploy-staging.yml`.)
4. Check that the **Firebase Cloud Messaging API** (V1) is enabled in Google Cloud for both
   projects (console -> APIs & Services). The functions' default service account may send.
5. Deploy (push to main / staging). The next build shows the push part in the profile.

## Testing

Vitest only (no Playwright: push cannot be checked meaningfully in a browser test):
`tests/lib/pushRouting.spec.ts`, `tests/lib/push.spec.ts`, `tests/components/pushMessaging.spec.ts`,
`NotificationPreferencesCard.spec.tsx`, `userPreferences.spec.ts`, `chatMailNotify.spec.ts`
(delivery decisions), rules spec above. `push-sw.js` has no automated test.
By hand on staging: Android Chrome and an iPhone with the app on the home screen; switch on in
the profile, then approve / reject / ask a question as another account, write a private message,
mention the person, write in the Event Chat of their event (with the app closed or in the
background; with the app in front nothing shows, except on iPhone).
