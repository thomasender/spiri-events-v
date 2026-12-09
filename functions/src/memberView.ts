// Pure logic for "Ansicht als …" (Super-Admin support view of a member,
// callable adminGetMemberView in adminMembers.ts, docs/view-as-member.md).
// What the Super-Admin gets is deliberately narrow: a whitelisted part of the
// private profile, the favourite ids and, for the Postfach, ONLY metadata
// (number of conversations, partner name, time of the last message, unread).
// Message texts (incl. the thread summary `lastMessageText`) never leave the
// server. No Firebase imports, so it is unit-testable
// (tests/lib/memberView.spec.ts).

type Doc = Record<string, unknown>;

export interface MailboxThread {
  id: string;
  data: Doc;
}

export interface MailboxConversation {
  partnerName: string;
  lastMessageAt: string | null;
  unread: boolean;
}

export interface MailboxMetadata {
  conversationCount: number;
  unreadCount: number;
  conversations: MailboxConversation[];
}

export const DELETED_MEMBER_NAME = 'Gelöschtes Mitglied';

function millisOf(value: unknown): number | null {
  if (!value) return null;
  if (typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function toIso(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString();
}

/** The other participant of a 1:1 thread (id = the two uids, sorted, joined by "_"). */
export function threadPartnerUid(subjectUid: string, thread: MailboxThread): string | null {
  const fromData = Array.isArray(thread.data.participants)
    ? (thread.data.participants as unknown[]).filter((p): p is string => typeof p === 'string')
    : [];
  const uids = fromData.length === 2 ? fromData : thread.id.split('_');
  if (!uids.includes(subjectUid)) return null;
  return uids.find((u) => u !== subjectUid) ?? null;
}

/** Partner uids of the threads (to look up their public display names). */
export function mailboxPartnerUids(subjectUid: string, threads: MailboxThread[]): string[] {
  const out = new Set<string>();
  for (const t of threads) {
    const partner = threadPartnerUid(subjectUid, t);
    if (partner) out.add(partner);
  }
  return [...out];
}

/**
 * Same "unread" as the Postfach (docs/messenger.md): the last message is from
 * the other person and newer than the member's own readAt entry.
 */
export function threadUnreadFor(subjectUid: string, data: Doc): boolean {
  const lastBy = data.lastMessageBy;
  if (typeof lastBy !== 'string' || lastBy === subjectUid) return false;
  const lastAt = millisOf(data.lastMessageAt);
  if (lastAt === null) return false;
  const readAt =
    data.readAt && typeof data.readAt === 'object' ? (data.readAt as Doc)[subjectUid] : null;
  const readMs = millisOf(readAt);
  return readMs === null || lastAt > readMs;
}

/**
 * Postfach metadata of a member, newest conversation first. Reads ONLY
 * participants, lastMessageAt, lastMessageBy and readAt of each thread; the
 * result is built field by field, so lastMessageText (or anything else on the
 * thread) cannot end up in it.
 */
export function buildMailboxMetadata(
  subjectUid: string,
  threads: MailboxThread[],
  partnerNames: Map<string, string>
): MailboxMetadata {
  const rows: Array<MailboxConversation & { ms: number }> = [];
  for (const t of threads) {
    const partner = threadPartnerUid(subjectUid, t);
    if (!partner) continue;
    const ms = millisOf(t.data.lastMessageAt);
    rows.push({
      partnerName: partnerNames.get(partner) || DELETED_MEMBER_NAME,
      lastMessageAt: toIso(ms),
      unread: threadUnreadFor(subjectUid, t.data),
      ms: ms ?? 0,
    });
  }
  rows.sort((a, b) => b.ms - a.ms);
  const conversations = rows.map(({ partnerName, lastMessageAt, unread }) => ({
    partnerName,
    lastMessageAt,
    unread,
  }));
  return {
    conversationCount: conversations.length,
    unreadCount: conversations.filter((c) => c.unread).length,
    conversations,
  };
}

// ── Profile ───────────────────────────────────────────────────────────────

export interface MemberViewAuth {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  disabled?: boolean;
  displayName?: string;
  metadata?: { creationTime?: string; lastSignInTime?: string };
}

export interface MemberViewProfile {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  disabled: boolean;
  createdAt: string | null;
  lastSignInAt: string | null;
  displayName: string;
  username: string;
  slug: string;
  bio: string;
  website: string;
  contact: string;
  socialMedia: Record<string, string>;
  listedInDirectory: boolean;
  directoryCategories: string[];
  directoryRegions: string[];
  /** Mail and push switches of the profile (true/false only). */
  notifications: Record<string, boolean>;
  instagramConsentDefault: boolean;
  showOnlineStatus: boolean;
  allowMentions: boolean;
  onboardingCompleted: boolean;
  termsVersion: string;
}

// The switches the profile page shows (src/hooks/useProfile.js).
export const MEMBER_VIEW_NOTIFICATION_KEYS = [
  'notifyOnSubmitted',
  'notifyOnChangesRequested',
  'notifyOnPublished',
  'notifyOnDeleted',
  'notifyOnContactMessage',
  'notifyOnFavoriteCancelled',
  'notifyOnDirectMessage',
  'notifyOnEventChat',
  'notifyNewsletter',
  'pushOnEventStatus',
  'pushOnDirectMessage',
  'pushOnMention',
  'pushOnEventChat',
  'pushStaffReview',
] as const;

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function isoOf(value: string | undefined): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/**
 * Whitelisted profile for the support view: what the member sees on her own
 * profile page, without location data (placeSelection), saved venues, event
 * form memory or tokens. Public fields win over the private copy.
 */
export function pickMemberProfile(
  user: MemberViewAuth,
  privateDoc: Doc | null,
  publicDoc: Doc | null
): MemberViewProfile {
  const merged: Doc = { ...(privateDoc ?? {}), ...(publicDoc ?? {}) };
  const socialRaw =
    merged.socialMedia && typeof merged.socialMedia === 'object' ? (merged.socialMedia as Doc) : {};
  const socialMedia: Record<string, string> = {};
  for (const [k, v] of Object.entries(socialRaw)) {
    if (typeof v === 'string' && v.trim()) socialMedia[k] = v.trim();
  }
  const notifications: Record<string, boolean> = {};
  for (const key of MEMBER_VIEW_NOTIFICATION_KEYS) {
    if (typeof privateDoc?.[key] === 'boolean') notifications[key] = privateDoc[key] as boolean;
  }
  return {
    uid: user.uid,
    email: user.email ?? null,
    emailVerified: user.emailVerified === true,
    disabled: user.disabled === true,
    createdAt: isoOf(user.metadata?.creationTime),
    lastSignInAt: isoOf(user.metadata?.lastSignInTime),
    displayName: str(merged.displayName) || str(user.displayName),
    username: str(merged.username),
    slug: str(merged.slug),
    bio: str(merged.bio),
    website: str(merged.website),
    contact: str(merged.contact),
    socialMedia,
    listedInDirectory: merged.listedInDirectory === true,
    directoryCategories: strList(merged.directoryCategories),
    directoryRegions: strList(merged.directoryRegions),
    notifications,
    instagramConsentDefault: privateDoc?.instagramConsentDefault === true,
    showOnlineStatus: merged.showOnlineStatus === true,
    allowMentions: merged.allowMentions !== false,
    onboardingCompleted: privateDoc?.onboardingCompleted === true,
    termsVersion: str(privateDoc?.termsVersion),
  };
}

// ── Favourites ────────────────────────────────────────────────────────────

export interface MemberViewFavorite {
  eventId: string;
  title: string;
  date: string | null;
  slug: string | null;
  status: string | null;
  /** false: the event no longer exists. */
  exists: boolean;
}

export function buildFavoriteRows(ids: string[], events: Map<string, Doc>): MemberViewFavorite[] {
  return ids.map((eventId) => {
    const e = events.get(eventId);
    if (!e) return { eventId, title: '', date: null, slug: null, status: null, exists: false };
    const date = typeof e.date === 'string' ? e.date.slice(0, 10) : null;
    return {
      eventId,
      title: str(e.title),
      date: date || null,
      slug: str(e.slug) || null,
      status: str(e.status) || null,
      exists: true,
    };
  });
}

// ── Staff role of the member (for the tabs the view shows) ─────────────────

export interface MemberViewStaff {
  role: 'Admin' | 'RegionModerator' | null;
  regionIds: string[];
}

/** Same reading as memberStaffRole in adminMembers.ts, plus the moderator's regions. */
export function memberViewStaff(
  roleDoc: Doc | null,
  claims: Record<string, unknown> | undefined
): MemberViewStaff {
  if (claims?.role === 'Admin') return { role: 'Admin', regionIds: [] };
  if (!roleDoc) return { role: null, regionIds: [] };
  if (roleDoc.role === 'RegionModerator') {
    return { role: 'RegionModerator', regionIds: strList(roleDoc.regionIds) };
  }
  return { role: 'Admin', regionIds: [] };
}

// ── Moderation log ("Protokoll") ──────────────────────────────────────────

export const MEMBER_VIEW_ACTION = 'member_view';

/**
 * Entry in moderation_log for one opened support view. Same flat shape as
 * the event entries (functions/src/moderationLog.ts) so the "Protokoll" tab
 * and its filters work unchanged: the member's name sits in eventTitle, her
 * uid in ownerUid; eventId stays empty (Fun Facts skip entries without one).
 */
export function buildMemberViewLogEntry(input: {
  actorUid: string;
  actorName: string | null;
  subjectUid: string;
  subjectName: string;
}) {
  return {
    action: MEMBER_VIEW_ACTION,
    eventId: '',
    eventTitle: input.subjectName.slice(0, 200),
    eventSlug: null,
    eventDate: null,
    regionId: null,
    category: null,
    city: null,
    ownerUid: input.subjectUid,
    statusFrom: null,
    statusTo: null,
    changedFields: [] as string[],
    reason: null,
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: 'Admin' as const,
    byStaff: true,
    source: 'callable' as const,
  };
}

export type MemberViewLogEntry = ReturnType<typeof buildMemberViewLogEntry>;
