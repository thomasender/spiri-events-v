/**
 * Who gets which push notification (Trello 6afe0f78 event review, 6b06b9d4
 * Postfach and chat; docs/push-notifications.md). Pure: no Firestore, no
 * Messaging, so Vitest covers it without an emulator
 * (tests/lib/pushRouting.spec.ts). The wiring lives in notifications.ts /
 * eventRevisionTrigger.ts / chat.ts, the sending in push.ts.
 *
 * The decisions reuse the mail routing (notificationRouting.ts decide*,
 * adminEventRouting.ts for the region, chatMailNotify.ts decide*Delivery for
 * the chat). Push texts carry the event title and the sender's name only,
 * never the content of a chat message.
 *
 * Organizer (createdBy), switch per kind (default on):
 *   - event approved                         pushOnEventStatus
 *   - event rejected                         pushOnEventStatus
 *   - question from the team (review chat)   pushOnEventStatus
 *   - message in the Event Chat of her event pushOnEventChat (1 per event / 15 min)
 * Members (default on):
 *   - new private message                    pushOnDirectMessage (1 per conversation / 5 min)
 *   - @mention in Lagerfeuer / Event Chat    pushOnMention (not limited)
 * Staff, opt-in pushStaffReview:
 *   - new submission (also re-submission): Super-Admins + moderators of the
 *     event's region
 *   - "in Klärung" event edited, or the organizer answered in the review chat:
 *     only the staff member responsible for the conversation
 * The person who caused it never gets a push.
 */
import type { NotificationDecision, EventLifecycleStatus } from './notificationRouting';
import { eventMailRegionId, moderatorUidsForRegion, type StaffDocEntry } from './adminEventRouting';
import type { EditAlertKind } from './eventEditNotice';
import type { NotificationPreferenceMap } from './userPreferences';
import type { ChatMailDecision } from './chatMailNotify';

export type PushPreferenceKey =
  | 'pushOnEventStatus'
  | 'pushStaffReview'
  | 'pushOnDirectMessage'
  | 'pushOnMention'
  | 'pushOnEventChat';

export interface PushMessage {
  title: string;
  body: string;
  /** Same-origin path the notification opens (the service worker resolves it). */
  link: string;
  /** Notifications with the same tag replace each other on the device. */
  tag: string;
}

export interface PushPlan {
  uids: string[];
  prefKey: PushPreferenceKey;
  message: PushMessage;
  /**
   * Rate limit: at most one push per `key` and person within `windowMs`
   * (marker push_throttle/{key}_{uid}). Absent = no limit.
   */
  throttle?: PushThrottle;
}

export interface PushThrottle {
  /** The event id for staff updates, `dm-<threadId>`, `event-chat-<eventId>`. */
  key: string;
  windowMs: number;
}

/** Edits and replies: at most one push per event and person in this window. */
export const PUSH_THROTTLE_MS = 15 * 60 * 1000;
/** Postfach: at most one push per conversation and recipient in this window. */
export const DM_PUSH_THROTTLE_MS = 5 * 60 * 1000;
/** Event Chat: at most one push per event to its organizer in this window. */
export const EVENT_CHAT_PUSH_THROTTLE_MS = 15 * 60 * 1000;

const TITLE_MAX = 80;

/** „Titel" for the text, shortened; a missing title reads "dein Event". */
function quotedTitle(title: string | null | undefined, fallback: string): string {
  const clean = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : '';
  if (!clean) return fallback;
  const short = clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1).trimEnd()}…` : clean;
  return `„${short}“`;
}

function eventPath(slug: string | null | undefined): string {
  return slug ? `/event/${slug}` : '/admin';
}

export function reviewPath(eventId: string): string {
  return `/admin?tab=review#${eventId}`;
}

function uidOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Organizer push after a status change ("genehmigt" / "abgelehnt"). Not for
 * "back to draft" or "deleted", not for the edit of an event that was already
 * approved (the organizer did that herself), and not when the organizer
 * approved / rejected her own event (`actorUid` = approvedBy / trashedBy).
 */
export function ownerStatusPush(input: {
  decision: NotificationDecision | null;
  beforeStatus: EventLifecycleStatus | null | undefined;
  ownerUid: string | null | undefined;
  actorUid?: string | null;
}): PushPlan | null {
  const { decision, beforeStatus } = input;
  const ownerUid = uidOrNull(input.ownerUid);
  if (!decision || !ownerUid) return null;
  if (uidOrNull(input.actorUid) === ownerUid) return null;
  const name = quotedTitle(decision.event.title, 'Dein Event');
  if (decision.type === 'published') {
    if (beforeStatus === 'approved') return null;
    return {
      uids: [ownerUid],
      prefKey: 'pushOnEventStatus',
      message: {
        title: 'Dein Event ist online',
        body: `${name} wurde genehmigt und ist jetzt im Kalender.`,
        link: eventPath(decision.event.slug),
        tag: `event-status-${decision.event.id}`,
      },
    };
  }
  if (decision.type === 'rejected') {
    return {
      uids: [ownerUid],
      prefKey: 'pushOnEventStatus',
      message: {
        title: 'Dein Event wurde abgelehnt',
        body: `${name} wurde leider nicht freigegeben. Mehr dazu in deinen Events.`,
        link: '/admin',
        tag: `event-status-${decision.event.id}`,
      },
    };
  }
  return null;
}

/** Organizer push for a question of the team in the review chat (changes_requested). */
export function ownerReviewMessagePush(input: {
  decision: NotificationDecision | null;
  ownerUid: string | null | undefined;
  authorUid?: string | null;
}): PushPlan | null {
  const { decision } = input;
  const ownerUid = uidOrNull(input.ownerUid);
  if (!decision || decision.type !== 'changes_requested' || !ownerUid) return null;
  if (uidOrNull(input.authorUid) === ownerUid) return null;
  return {
    uids: [ownerUid],
    // One switch "Meine Events" for approval, rejection and questions.
    prefKey: 'pushOnEventStatus',
    message: {
      title: 'Rückfrage zu deinem Event',
      body: `Das Team hat eine Frage zu ${quotedTitle(decision.event.title, 'deinem Event')}.`,
      link: eventPath(decision.event.slug),
      tag: `event-message-${decision.event.id}`,
    },
  };
}

/**
 * "Neu eingereicht": Super-Admins plus the moderators of the event's region
 * (never of another region), each once, without the person who submitted.
 */
export function staffSubmittedPush(input: {
  decision: NotificationDecision | null;
  eventData: unknown;
  superAdminUids: readonly string[];
  moderatorDocs: readonly StaffDocEntry[];
  actorUid?: string | null;
}): PushPlan | null {
  const { decision } = input;
  if (!decision || decision.type !== 'submitted') return null;
  const regionId = eventMailRegionId(input.eventData);
  const actor = uidOrNull(input.actorUid);
  const uids = Array.from(
    new Set([
      ...input.superAdminUids.filter((uid) => uidOrNull(uid)),
      ...moderatorUidsForRegion([...input.moderatorDocs], regionId),
    ])
  ).filter((uid) => uid !== actor);
  if (uids.length === 0) return null;
  return {
    uids,
    prefKey: 'pushStaffReview',
    message: {
      title: 'Neues Event eingereicht',
      body: `${quotedTitle(decision.event.title, 'Ein Event')} wartet auf eure Prüfung.`,
      link: reviewPath(decision.event.id),
      tag: `review-${decision.event.id}`,
    },
  };
}

/**
 * "Update in Klärung": the organizer changed a pending event the team asked
 * about. Only the responsible staff member (the adminAlerts recipient after
 * pickResponsibleStaff), never the fallback "all Super-Admins". A re-submission
 * (draft -> pending) already sends "Neues Event eingereicht", so no second push.
 */
export function staffEditPush(input: {
  eventId: string;
  title: string | null | undefined;
  kind: EditAlertKind | null;
  responsibleUid: string | null | undefined;
  actorUid?: string | null;
}): PushPlan | null {
  const responsible = uidOrNull(input.responsibleUid);
  if (input.kind !== 'edited' || !responsible) return null;
  if (responsible === uidOrNull(input.actorUid)) return null;
  return {
    uids: [responsible],
    prefKey: 'pushStaffReview',
    throttle: { key: input.eventId, windowMs: PUSH_THROTTLE_MS },
    message: {
      title: 'Update in Klärung',
      body: `${quotedTitle(input.title, 'Ein Event')} wurde überarbeitet.`,
      link: reviewPath(input.eventId),
      tag: `review-${input.eventId}`,
    },
  };
}

export interface ReviewMessageLike {
  authorRole?: unknown;
  authorUid?: unknown;
}

/**
 * Who a message in the review chat is "for" on the staff side, like
 * messageIsUnreadFor (src/utils/staffNotifications.js): only the organizer's
 * messages, only for the staff member responsible for the conversation (the
 * author of the first staff message). Unlike the red dot, no push while no
 * staff member has written yet: then the event is not "in Klärung".
 */
export function replyPushRecipient(
  message: ReviewMessageLike,
  responsibleUid: string | null | undefined
): string | null {
  if (message.authorRole !== 'User') return null;
  const responsible = uidOrNull(responsibleUid);
  if (!responsible || responsible === uidOrNull(message.authorUid)) return null;
  return responsible;
}

/** "Antwort im Review-Chat" to the responsible staff member (rate-limited). */
export function staffReplyPush(input: {
  eventId: string;
  title: string | null | undefined;
  message: ReviewMessageLike;
  responsibleUid: string | null | undefined;
}): PushPlan | null {
  const recipient = replyPushRecipient(input.message, input.responsibleUid);
  if (!recipient) return null;
  return {
    uids: [recipient],
    prefKey: 'pushStaffReview',
    throttle: { key: input.eventId, windowMs: PUSH_THROTTLE_MS },
    message: {
      title: 'Antwort in Klärung',
      body: `Neue Antwort zu ${quotedTitle(input.title, 'einem Event')}.`,
      link: reviewPath(input.eventId),
      tag: `review-${input.eventId}`,
    },
  };
}

/** Only the uids that switched this kind of push on. */
export function filterUidsByPushPreference(
  uids: readonly string[],
  prefKey: PushPreferenceKey,
  prefs: Map<string, NotificationPreferenceMap>
): string[] {
  return uids.filter((uid) => prefs.get(uid)?.[prefKey] === true);
}

/** True while the last push for this event and person is younger than the window. */
export function isPushThrottled(
  lastAtMs: number | null | undefined,
  nowMs: number,
  windowMs: number = PUSH_THROTTLE_MS
): boolean {
  return typeof lastAtMs === 'number' && nowMs - lastAtMs < windowMs;
}

/** Doc id of the rate-limit marker in `push_throttle` (server-only collection). */
export function pushThrottleDocId(key: string, uid: string): string {
  return `${key}_${uid}`;
}

// ---- Postfach and chat (Trello 6b06b9d4) ----

const NAME_MAX = 60;
/** The Weihnachtsfeier page has an Event Chat room without an event doc (src/lib/christmasPage.js). */
const CHRISTMAS_PAGE_ID = 'weihnachtsfeier';

/** The sender's public name, shortened; "Jemand" without one. */
function senderName(name: string | null | undefined): string {
  const clean = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (!clean) return 'Jemand';
  return clean.length > NAME_MAX ? `${clean.slice(0, NAME_MAX - 1).trimEnd()}…` : clean;
}

/**
 * New private message: the other participant, when the mail rules would let
 * the message through apart from the mail switch (decideDmDelivery: flag,
 * block, "keine Privatnachrichten", muted author, deleted/disabled accounts).
 * One push per conversation and recipient in DM_PUSH_THROTTLE_MS; the tag makes
 * a newer one replace the older on the device.
 */
export function directMessagePush(input: {
  decision: ChatMailDecision;
  threadId: string;
  recipientUid: string | null | undefined;
  authorUid: string;
  authorName: string | null | undefined;
}): PushPlan | null {
  const recipient = uidOrNull(input.recipientUid);
  const author = uidOrNull(input.authorUid);
  if (!input.decision.send || !recipient || !author || recipient === author) return null;
  return {
    uids: [recipient],
    prefKey: 'pushOnDirectMessage',
    throttle: { key: `dm-${input.threadId}`, windowMs: DM_PUSH_THROTTLE_MS },
    message: {
      title: `Neue Nachricht von ${senderName(input.authorName)}`,
      body: 'Tippe, um sie im Postfach zu lesen.',
      link: `/postfach/${encodeURIComponent(author)}`,
      tag: `dm-${input.threadId}`,
    },
  };
}

/**
 * New message in the Event Chat of an event: its organizer, with the same
 * exclusions as the organizer mail apart from the mail switch
 * (decideEventChatDelivery). One push per event in EVENT_CHAT_PUSH_THROTTLE_MS.
 */
export function eventChatPush(input: {
  decision: ChatMailDecision;
  eventId: string;
  organizerUid: string | null | undefined;
  authorUid: string;
  authorName: string | null | undefined;
  title: string | null | undefined;
  slug: string | null | undefined;
}): PushPlan | null {
  const organizer = uidOrNull(input.organizerUid);
  if (!input.decision.send || !organizer || organizer === uidOrNull(input.authorUid)) return null;
  return {
    uids: [organizer],
    prefKey: 'pushOnEventChat',
    throttle: { key: `event-chat-${input.eventId}`, windowMs: EVENT_CHAT_PUSH_THROTTLE_MS },
    message: {
      title: 'Neue Nachricht im Event Chat',
      body: `${senderName(input.authorName)} hat zu ${quotedTitle(input.title, 'deinem Event')} geschrieben.`,
      link: `/event/${encodeURIComponent(input.slug || input.eventId)}#kerzenraum`,
      // Shared with the mention push of the same room: one notice per room on the device.
      tag: `event-chat-${input.eventId}`,
    },
  };
}

export interface MentionPushInput {
  kind: 'lagerfeuer' | 'event';
  targetUid: string;
  authorUid: string;
  authorName: string | null | undefined;
  messageId: string;
  /** Lagerfeuer: the room (`lagerfeuer` or a region id). */
  roomId?: string | null;
  eventId?: string | null;
  eventSlug?: string | null;
  eventTitle?: string | null;
  /** The target blocked the author in the Postfach. */
  blocked: boolean;
  /** The author is muted / banned in the chat. */
  authorBanned: boolean;
  /** The target's account exists and is not disabled. */
  targetActive: boolean;
}

/** Same address as the bell (mentionLink in src/utils/mentions.js). */
function mentionLink(input: MentionPushInput): string {
  const anchor = `#msg-${input.messageId}`;
  if (input.kind === 'event') {
    if (input.eventId === CHRISTMAS_PAGE_ID) return `/weihnachtsfeier${anchor}`;
    const slug = input.eventSlug || input.eventId;
    return slug ? `/event/${encodeURIComponent(slug)}${anchor}` : '/';
  }
  return input.roomId
    ? `/chat?raum=${encodeURIComponent(input.roomId)}${anchor}`
    : `/chat${anchor}`;
}

/**
 * @mention in the Lagerfeuer or an Event Chat, for one person the bell notice
 * was written for (allowMentions and chat flag are checked there). Not for the
 * author, a target who blocked the author, a muted author or an inactive
 * account. Not rate-limited; the tag (per room) replaces the older notice.
 */
export function mentionPush(input: MentionPushInput): PushPlan | null {
  const target = uidOrNull(input.targetUid);
  if (!target || target === uidOrNull(input.authorUid)) return null;
  if (input.blocked || input.authorBanned || !input.targetActive) return null;
  const where =
    input.kind === 'event'
      ? input.eventId === CHRISTMAS_PAGE_ID
        ? 'Im Event Chat der Weihnachtsfeier'
        : `Im Event Chat zu ${quotedTitle(input.eventTitle, 'einem Event')}`
      : 'Im Lagerfeuer';
  return {
    uids: [target],
    prefKey: 'pushOnMention',
    message: {
      title: `${senderName(input.authorName)} hat dich erwähnt`,
      body: `${where}. Tippe, um die Nachricht zu sehen.`,
      link: mentionLink(input),
      tag:
        input.kind === 'event'
          ? `event-chat-${input.eventId ?? ''}`
          : `mention-${input.roomId || 'lagerfeuer'}`,
    },
  };
}
