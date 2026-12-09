import { describe, it, expect } from 'vitest';
import {
  DM_PUSH_THROTTLE_MS,
  EVENT_CHAT_PUSH_THROTTLE_MS,
  PUSH_THROTTLE_MS,
  directMessagePush,
  eventChatPush,
  filterUidsByPushPreference,
  mentionPush,
  type MentionPushInput,
  isPushThrottled,
  ownerReviewMessagePush,
  ownerStatusPush,
  pushThrottleDocId,
  replyPushRecipient,
  staffEditPush,
  staffReplyPush,
  staffSubmittedPush,
} from '../../functions/src/pushRouting';
import type { NotificationDecision } from '../../functions/src/notificationRouting';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../../functions/src/userPreferences';

const event = { id: 'ev1', title: 'Klangreise', slug: 'klangreise', organizer: null };

const decision = (type: string, extra: Record<string, unknown> = {}) =>
  ({ type, event, recipient: 'owner@x.at', ...extra }) as unknown as NotificationDecision;

describe('ownerStatusPush', () => {
  it('"genehmigt" goes to the organizer with the event title and link', () => {
    expect(
      ownerStatusPush({
        decision: decision('published'),
        beforeStatus: 'pending',
        ownerUid: 'owner',
        actorUid: 'admin',
      })
    ).toEqual({
      uids: ['owner'],
      prefKey: 'pushOnEventStatus',
      message: {
        title: 'Dein Event ist online',
        body: '„Klangreise“ wurde genehmigt und ist jetzt im Kalender.',
        link: '/event/klangreise',
        tag: 'event-status-ev1',
      },
    });
  });

  it('"abgelehnt" goes to the organizer', () => {
    const plan = ownerStatusPush({
      decision: decision('rejected', { reason: 'Privates' }),
      beforeStatus: 'pending',
      ownerUid: 'owner',
    });
    expect(plan?.uids).toEqual(['owner']);
    expect(plan?.message.title).toBe('Dein Event wurde abgelehnt');
    // The reason stays in the mail / the app, never in the push text.
    expect(plan?.message.body).not.toContain('Privates');
  });

  it('no push for "zurück in Entwurf", "gelöscht" or a submission', () => {
    for (const type of ['unpublished', 'deleted', 'submitted']) {
      expect(
        ownerStatusPush({ decision: decision(type), beforeStatus: 'approved', ownerUid: 'owner' })
      ).toBeNull();
    }
  });

  it('no push when the organizer edited her already approved event', () => {
    expect(
      ownerStatusPush({
        decision: decision('published'),
        beforeStatus: 'approved',
        ownerUid: 'owner',
      })
    ).toBeNull();
  });

  it('no push when the organizer approved her own event', () => {
    expect(
      ownerStatusPush({
        decision: decision('published'),
        beforeStatus: 'pending',
        ownerUid: 'owner',
        actorUid: 'owner',
      })
    ).toBeNull();
  });

  it('no push without decision or organizer uid', () => {
    expect(
      ownerStatusPush({ decision: null, beforeStatus: 'pending', ownerUid: 'owner' })
    ).toBeNull();
    expect(
      ownerStatusPush({ decision: decision('published'), beforeStatus: 'pending', ownerUid: null })
    ).toBeNull();
  });

  it('shortens very long titles and falls back without one', () => {
    const long = { ...event, title: 'A'.repeat(200) };
    const plan = ownerStatusPush({
      decision: { type: 'published', event: long, recipient: 'x' } as NotificationDecision,
      beforeStatus: 'pending',
      ownerUid: 'owner',
    });
    expect(plan!.message.body.length).toBeLessThan(140);
    const untitled = ownerStatusPush({
      decision: {
        type: 'published',
        event: { ...event, title: '', slug: null },
        recipient: 'x',
      } as NotificationDecision,
      beforeStatus: 'pending',
      ownerUid: 'owner',
    });
    expect(untitled!.message.body).toMatch(/^Dein Event wurde genehmigt/);
    expect(untitled!.message.link).toBe('/admin');
  });
});

describe('ownerReviewMessagePush', () => {
  const question = decision('changes_requested', {
    context: {
      messageId: 'm1',
      authorName: 'Jana',
      text: 'Bitte Ort ergänzen, private Nummer 0664…',
    },
  });

  it('"Rückfrage" goes to the organizer without the chat text', () => {
    const plan = ownerReviewMessagePush({
      decision: question,
      ownerUid: 'owner',
      authorUid: 'jana',
    });
    expect(plan?.uids).toEqual(['owner']);
    // One switch "Meine Events" for approval, rejection and questions.
    expect(plan?.prefKey).toBe('pushOnEventStatus');
    expect(plan?.message.body).toBe('Das Team hat eine Frage zu „Klangreise“.');
    expect(JSON.stringify(plan)).not.toContain('0664');
  });

  it('no push for the organizer’s own message or other decisions', () => {
    expect(
      ownerReviewMessagePush({ decision: question, ownerUid: 'owner', authorUid: 'owner' })
    ).toBeNull();
    expect(
      ownerReviewMessagePush({ decision: decision('published'), ownerUid: 'owner' })
    ).toBeNull();
    expect(ownerReviewMessagePush({ decision: null, ownerUid: 'owner' })).toBeNull();
  });
});

describe('filterUidsByPushPreference', () => {
  it('keeps the people with the topic on (member topics default on, team opt-in)', () => {
    const prefs = new Map([
      ['anna', { ...DEFAULT_NOTIFICATION_PREFERENCES }],
      ['ben', { ...DEFAULT_NOTIFICATION_PREFERENCES, pushOnEventStatus: false }],
    ]);
    expect(filterUidsByPushPreference(['anna', 'ben', 'carl'], 'pushOnEventStatus', prefs)).toEqual(
      ['anna']
    );
    expect(filterUidsByPushPreference(['anna'], 'pushOnMention', prefs)).toEqual(['anna']);
    expect(filterUidsByPushPreference(['anna'], 'pushStaffReview', prefs)).toEqual([]);
  });
});

describe('staffSubmittedPush', () => {
  const moderatorDocs = [
    { uid: 'mod-vbg', data: { role: 'RegionModerator', regionIds: ['vorarlberg'] } },
    { uid: 'mod-tirol', data: { role: 'RegionModerator', regionIds: ['tirol'] } },
    { uid: 'mod-none', data: { role: 'RegionModerator', regionIds: [] } },
  ];
  const submitted = decision('submitted', { recipient: 'admins' });

  it('goes to the Super-Admins and the moderators of the event region', () => {
    const plan = staffSubmittedPush({
      decision: submitted,
      eventData: { regionId: 'tirol' },
      superAdminUids: ['peter', 'thomas'],
      moderatorDocs,
      actorUid: 'owner',
    });
    expect(plan?.uids).toEqual(['peter', 'thomas', 'mod-tirol']);
    expect(plan?.prefKey).toBe('pushStaffReview');
    expect(plan?.message).toEqual({
      title: 'Neues Event eingereicht',
      body: '„Klangreise“ wartet auf eure Prüfung.',
      link: '/admin?tab=review#ev1',
      tag: 'review-ev1',
    });
  });

  it('an event without region counts as Vorarlberg', () => {
    const plan = staffSubmittedPush({
      decision: submitted,
      eventData: {},
      superAdminUids: [],
      moderatorDocs,
    });
    expect(plan?.uids).toEqual(['mod-vbg']);
  });

  it('leaves out the person who submitted (a moderator submitting in her own region)', () => {
    const plan = staffSubmittedPush({
      decision: submitted,
      eventData: { regionId: 'vorarlberg' },
      superAdminUids: ['peter', 'mod-vbg'],
      moderatorDocs,
      actorUid: 'mod-vbg',
    });
    expect(plan?.uids).toEqual(['peter']);
  });

  it('nothing for other decisions or when nobody is left', () => {
    expect(
      staffSubmittedPush({
        decision: decision('published'),
        eventData: {},
        superAdminUids: ['p'],
        moderatorDocs,
      })
    ).toBeNull();
    expect(
      staffSubmittedPush({
        decision: submitted,
        eventData: { regionId: 'wien' },
        superAdminUids: ['p'],
        moderatorDocs: [],
        actorUid: 'p',
      })
    ).toBeNull();
  });
});

describe('staffEditPush', () => {
  it('"Update in Klärung" only to the responsible staff member, rate-limited', () => {
    expect(
      staffEditPush({
        eventId: 'ev1',
        title: 'Klangreise',
        kind: 'edited',
        responsibleUid: 'jana',
        actorUid: 'owner',
      })
    ).toEqual({
      uids: ['jana'],
      prefKey: 'pushStaffReview',
      throttle: { key: 'ev1', windowMs: PUSH_THROTTLE_MS },
      message: {
        title: 'Update in Klärung',
        body: '„Klangreise“ wurde überarbeitet.',
        link: '/admin?tab=review#ev1',
        tag: 'review-ev1',
      },
    });
  });

  it('no push without a responsible person (alert fallback to all admins is not pushed)', () => {
    expect(
      staffEditPush({ eventId: 'ev1', title: 'x', kind: 'edited', responsibleUid: null })
    ).toBeNull();
  });

  it('no second push for a re-submission (that is "Neues Event eingereicht")', () => {
    expect(
      staffEditPush({ eventId: 'ev1', title: 'x', kind: 'resubmitted', responsibleUid: 'jana' })
    ).toBeNull();
  });

  it('never to the person who edited', () => {
    expect(
      staffEditPush({
        eventId: 'ev1',
        title: 'x',
        kind: 'edited',
        responsibleUid: 'jana',
        actorUid: 'jana',
      })
    ).toBeNull();
  });
});

describe('replyPushRecipient / staffReplyPush', () => {
  it('an organizer reply goes to the responsible staff member', () => {
    expect(replyPushRecipient({ authorRole: 'User', authorUid: 'owner' }, 'jana')).toBe('jana');
    const plan = staffReplyPush({
      eventId: 'ev1',
      title: 'Klangreise',
      message: { authorRole: 'User', authorUid: 'owner' },
      responsibleUid: 'jana',
    });
    expect(plan?.uids).toEqual(['jana']);
    expect(plan?.throttle).toEqual({ key: 'ev1', windowMs: PUSH_THROTTLE_MS });
    expect(plan?.message.body).toBe('Neue Antwort zu „Klangreise“.');
  });

  it('staff messages, own messages and conversations without staff get no push', () => {
    expect(replyPushRecipient({ authorRole: 'Admin', authorUid: 'ben' }, 'jana')).toBeNull();
    expect(replyPushRecipient({ authorRole: 'User', authorUid: 'jana' }, 'jana')).toBeNull();
    expect(replyPushRecipient({ authorRole: 'User', authorUid: 'owner' }, null)).toBeNull();
  });
});

describe('push rate limit', () => {
  const now = 1_000_000_000;

  it('allows one push per event and person in 15 minutes', () => {
    expect(PUSH_THROTTLE_MS).toBe(15 * 60 * 1000);
    expect(isPushThrottled(null, now)).toBe(false);
    expect(isPushThrottled(now - 60_000, now)).toBe(true);
    expect(isPushThrottled(now - PUSH_THROTTLE_MS + 1, now)).toBe(true);
    expect(isPushThrottled(now - PUSH_THROTTLE_MS, now)).toBe(false);
  });

  it('keys the marker by event and person', () => {
    expect(pushThrottleDocId('ev1', 'jana')).toBe('ev1_jana');
  });
});

describe('directMessagePush', () => {
  const ok = { send: true } as const;

  it('"Neue Nachricht von <Name>" to the other participant, without the text', () => {
    expect(
      directMessagePush({
        decision: ok,
        threadId: 'anna_ben',
        recipientUid: 'ben',
        authorUid: 'anna',
        authorName: 'Anna Maria',
      })
    ).toEqual({
      uids: ['ben'],
      prefKey: 'pushOnDirectMessage',
      throttle: { key: 'dm-anna_ben', windowMs: DM_PUSH_THROTTLE_MS },
      message: {
        title: 'Neue Nachricht von Anna Maria',
        body: 'Tippe, um sie im Postfach zu lesen.',
        link: '/postfach/anna',
        tag: 'dm-anna_ben',
      },
    });
    expect(DM_PUSH_THROTTLE_MS).toBe(5 * 60 * 1000);
  });

  it('falls back to "Jemand" and shortens long names', () => {
    const plan = (authorName: string | null) =>
      directMessagePush({
        decision: ok,
        threadId: 'anna_ben',
        recipientUid: 'ben',
        authorUid: 'anna',
        authorName,
      });
    expect(plan(null)?.message.title).toBe('Neue Nachricht von Jemand');
    expect(plan('  ')?.message.title).toBe('Neue Nachricht von Jemand');
    expect(plan('A'.repeat(200))!.message.title.length).toBeLessThan(90);
  });

  it('nothing when the shared mail/push checks say no (block, no DMs, banned, ...)', () => {
    for (const reason of ['blocked', 'no_direct_messages', 'author_banned', 'flag_off'] as const) {
      expect(
        directMessagePush({
          decision: { send: false, reason },
          threadId: 'anna_ben',
          recipientUid: 'ben',
          authorUid: 'anna',
          authorName: 'Anna',
        })
      ).toBeNull();
    }
  });

  it('never to the author herself or without recipient', () => {
    const base = { decision: ok, threadId: 'anna_ben', authorUid: 'anna', authorName: 'A' };
    expect(directMessagePush({ ...base, recipientUid: 'anna' })).toBeNull();
    expect(directMessagePush({ ...base, recipientUid: null })).toBeNull();
  });
});

describe('eventChatPush', () => {
  const input = {
    decision: { send: true } as const,
    eventId: 'ev1',
    organizerUid: 'host',
    authorUid: 'guest',
    authorName: 'Lena',
    title: 'Klangreise',
    slug: 'klangreise',
  };

  it('goes to the organizer, one per event in 15 minutes', () => {
    expect(eventChatPush(input)).toEqual({
      uids: ['host'],
      prefKey: 'pushOnEventChat',
      throttle: { key: 'event-chat-ev1', windowMs: EVENT_CHAT_PUSH_THROTTLE_MS },
      message: {
        title: 'Neue Nachricht im Event Chat',
        body: 'Lena hat zu „Klangreise“ geschrieben.',
        link: '/event/klangreise#kerzenraum',
        tag: 'event-chat-ev1',
      },
    });
    expect(EVENT_CHAT_PUSH_THROTTLE_MS).toBe(15 * 60 * 1000);
  });

  it('nothing for the organizer’s own message, without organizer or when the checks say no', () => {
    expect(eventChatPush({ ...input, authorUid: 'host' })).toBeNull();
    expect(eventChatPush({ ...input, organizerUid: null })).toBeNull();
    expect(
      eventChatPush({ ...input, decision: { send: false, reason: 'event_not_approved' } })
    ).toBeNull();
  });

  it('links by id when the event has no slug', () => {
    expect(eventChatPush({ ...input, slug: null })?.message.link).toBe('/event/ev1#kerzenraum');
  });
});

describe('mentionPush', () => {
  const lagerfeuer: MentionPushInput = {
    kind: 'lagerfeuer',
    targetUid: 'ben',
    authorUid: 'anna',
    authorName: 'Anna',
    messageId: 'm1',
    roomId: 'lagerfeuer',
    blocked: false,
    authorBanned: false,
    targetActive: true,
  };

  it('Lagerfeuer: names the person and the room, links to the message, no rate limit', () => {
    expect(mentionPush(lagerfeuer)).toEqual({
      uids: ['ben'],
      prefKey: 'pushOnMention',
      message: {
        title: 'Anna hat dich erwähnt',
        body: 'Im Lagerfeuer. Tippe, um die Nachricht zu sehen.',
        link: '/chat?raum=lagerfeuer#msg-m1',
        tag: 'mention-lagerfeuer',
      },
    });
  });

  it('Event Chat: names the event and shares the tag with the organizer push', () => {
    const plan = mentionPush({
      ...lagerfeuer,
      kind: 'event',
      roomId: null,
      eventId: 'ev1',
      eventSlug: 'klangreise',
      eventTitle: 'Klangreise',
    });
    expect(plan?.message.body).toBe(
      'Im Event Chat zu „Klangreise“. Tippe, um die Nachricht zu sehen.'
    );
    expect(plan?.message.link).toBe('/event/klangreise#msg-m1');
    expect(plan?.message.tag).toBe('event-chat-ev1');
  });

  it('the Weihnachtsfeier room has its own page', () => {
    const plan = mentionPush({
      ...lagerfeuer,
      kind: 'event',
      roomId: null,
      eventId: 'weihnachtsfeier',
    });
    expect(plan?.message.link).toBe('/weihnachtsfeier#msg-m1');
  });

  it('nothing for the author, a block, a muted author or an inactive account', () => {
    expect(mentionPush({ ...lagerfeuer, targetUid: 'anna' })).toBeNull();
    expect(mentionPush({ ...lagerfeuer, blocked: true })).toBeNull();
    expect(mentionPush({ ...lagerfeuer, authorBanned: true })).toBeNull();
    expect(mentionPush({ ...lagerfeuer, targetActive: false })).toBeNull();
  });
});
