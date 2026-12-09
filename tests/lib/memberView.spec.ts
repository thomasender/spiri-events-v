import { describe, it, expect } from 'vitest';
import {
  DELETED_MEMBER_NAME,
  buildFavoriteRows,
  buildMailboxMetadata,
  buildMemberViewLogEntry,
  mailboxPartnerUids,
  memberViewStaff,
  pickMemberProfile,
  type MailboxThread,
} from '../../functions/src/memberView';
import { memberViewHandler, type MemberViewDeps } from '../../functions/src/adminMembers';

type Doc = Record<string, unknown>;

const ts = (ms: number) => ({ toMillis: () => ms });
const SECRET = 'Streng geheimer Nachrichtentext';

const threads: MailboxThread[] = [
  {
    id: 'anna_me',
    data: {
      participants: ['anna', 'me'],
      lastMessageText: SECRET,
      lastMessageAt: ts(2000),
      lastMessageBy: 'anna',
      readAt: { me: ts(1000) },
    },
  },
  {
    id: 'bob_me',
    data: {
      participants: ['bob', 'me'],
      lastMessageText: SECRET,
      lastMessageAt: ts(5000),
      lastMessageBy: 'me',
      readAt: {},
    },
  },
  {
    id: 'gone_me',
    data: {
      participants: ['gone', 'me'],
      lastMessageText: SECRET,
      lastMessageAt: ts(3000),
      lastMessageBy: 'gone',
      readAt: { me: ts(4000) },
    },
  },
];
const names = new Map([
  ['anna', 'Anna'],
  ['bob', 'Bob'],
]);

describe('buildMailboxMetadata', () => {
  it('lists partner, last message time and unread, newest first', () => {
    const res = buildMailboxMetadata('me', threads, names);
    expect(res.conversationCount).toBe(3);
    expect(res.unreadCount).toBe(1);
    expect(res.conversations).toEqual([
      { partnerName: 'Bob', lastMessageAt: new Date(5000).toISOString(), unread: false },
      {
        partnerName: DELETED_MEMBER_NAME,
        lastMessageAt: new Date(3000).toISOString(),
        unread: false,
      },
      { partnerName: 'Anna', lastMessageAt: new Date(2000).toISOString(), unread: true },
    ]);
  });

  it('never passes on any message text', () => {
    const res = buildMailboxMetadata('me', threads, names);
    const json = JSON.stringify(res);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain('lastMessageText');
    for (const c of res.conversations) {
      expect(Object.keys(c).sort()).toEqual(['lastMessageAt', 'partnerName', 'unread']);
    }
  });

  it('skips threads the member is not part of and reads partners off the id', () => {
    const foreign = { id: 'x_y', data: { participants: ['x', 'y'] } };
    const legacy = { id: 'carl_me', data: { lastMessageAt: ts(1) } };
    expect(mailboxPartnerUids('me', [foreign, legacy])).toEqual(['carl']);
    expect(buildMailboxMetadata('me', [foreign], names).conversationCount).toBe(0);
  });
});

describe('pickMemberProfile', () => {
  it('keeps the profile fields and drops location, venues and unknown fields', () => {
    const profile = pickMemberProfile(
      { uid: 'u', email: 'u@x.at', emailVerified: true, metadata: {} },
      {
        displayName: 'Old',
        notifyOnPublished: false,
        placeSelection: { lat: 47, lng: 9 },
        savedVenues: [{ name: 'Studio' }],
        eventFormDefaults: { place: 'x' },
        somethingSecret: 'nope',
      },
      { displayName: 'Uschi', username: 'uschi', socialMedia: { instagram: ' @u ' } }
    );
    expect(profile).toMatchObject({
      uid: 'u',
      email: 'u@x.at',
      displayName: 'Uschi',
      username: 'uschi',
      socialMedia: { instagram: '@u' },
      notifications: { notifyOnPublished: false },
    });
    const json = JSON.stringify(profile);
    for (const hidden of [
      'placeSelection',
      'savedVenues',
      'eventFormDefaults',
      'somethingSecret',
    ]) {
      expect(json).not.toContain(hidden);
    }
  });
});

describe('buildFavoriteRows / memberViewStaff / log entry', () => {
  it('marks favourites of deleted events', () => {
    const rows = buildFavoriteRows(
      ['e1', 'e2'],
      new Map([['e1', { title: 'Yoga', date: '2026-12-24', slug: 'yoga', status: 'approved' }]])
    );
    expect(rows).toEqual([
      {
        eventId: 'e1',
        title: 'Yoga',
        date: '2026-12-24',
        slug: 'yoga',
        status: 'approved',
        exists: true,
      },
      { eventId: 'e2', title: '', date: null, slug: null, status: null, exists: false },
    ]);
  });

  it('reads the staff role like the members list', () => {
    expect(memberViewStaff(null, undefined)).toEqual({ role: null, regionIds: [] });
    expect(memberViewStaff(null, { role: 'Admin' })).toEqual({ role: 'Admin', regionIds: [] });
    expect(memberViewStaff({ role: 'RegionModerator', regionIds: ['tirol'] }, {})).toEqual({
      role: 'RegionModerator',
      regionIds: ['tirol'],
    });
  });

  it('log entry: who looked at whom, counted as team action', () => {
    expect(
      buildMemberViewLogEntry({
        actorUid: 'a',
        actorName: 'Admin',
        subjectUid: 'u',
        subjectName: 'Uschi',
      })
    ).toMatchObject({
      action: 'member_view',
      eventId: '',
      eventTitle: 'Uschi',
      ownerUid: 'u',
      actorUid: 'a',
      actorRole: 'Admin',
      byStaff: true,
    });
  });
});

describe('memberViewHandler', () => {
  function makeDeps(overrides: Partial<MemberViewDeps> = {}) {
    const roles: Record<string, Doc> = {
      admin: { role: 'Admin' },
      mod: { role: 'RegionModerator', regionIds: ['tirol'] },
    };
    const docs: Record<string, Doc> = {
      'users/me': { notifyOnPublished: true },
      'users/me/publicProfile/data': { displayName: 'Me' },
      'users/admin/publicProfile/data': { displayName: 'Peter' },
      'users/anna/publicProfile/data': { displayName: 'Anna' },
      'events/e1': { title: 'Yoga' },
    };
    const log: unknown[] = [];
    const deps: MemberViewDeps = {
      readRoleDoc: async (uid) => roles[uid] ?? null,
      getAuthUser: async (uid) => (uid === 'me' ? { uid: 'me', email: 'me@x.at' } : null),
      readDocs: async (paths) =>
        new Map(paths.filter((p) => docs[p]).map((p) => [p, docs[p]] as [string, Doc])),
      listFavoriteIds: async () => ['e1'],
      listThreads: async () => threads,
      writeLog: async (entry) => {
        log.push(entry);
      },
      ...overrides,
    };
    return { deps, log };
  }
  const call = (uid: string | null, data: unknown) => ({ auth: uid ? { uid } : null, data });

  it('only Super-Admins may open the view', async () => {
    const { deps, log } = makeDeps();
    await expect(memberViewHandler(call(null, { uid: 'me' }), deps)).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    await expect(memberViewHandler(call('mod', { uid: 'me' }), deps)).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await expect(memberViewHandler(call('someone', { uid: 'me' }), deps)).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect(log).toEqual([]);
  });

  it('logs the call and returns profile, favourites and Postfach metadata without text', async () => {
    const { deps, log } = makeDeps();
    const res = await memberViewHandler(call('admin', { uid: 'me' }), deps);
    expect(log).toEqual([
      expect.objectContaining({
        action: 'member_view',
        actorUid: 'admin',
        actorName: 'Peter',
        ownerUid: 'me',
        eventTitle: 'Me',
      }),
    ]);
    expect(res.profile.displayName).toBe('Me');
    expect(res.favorites.map((f) => f.title)).toEqual(['Yoga']);
    expect(res.mailbox.conversationCount).toBe(3);
    expect(JSON.stringify(res)).not.toContain(SECRET);
  });

  it('returns nothing when the log entry cannot be written', async () => {
    const { deps } = makeDeps({
      writeLog: async () => {
        throw new Error('down');
      },
    });
    await expect(memberViewHandler(call('admin', { uid: 'me' }), deps)).rejects.toMatchObject({
      code: 'internal',
    });
  });

  it('rejects a missing or unknown member', async () => {
    const { deps } = makeDeps();
    await expect(memberViewHandler(call('admin', {}), deps)).rejects.toMatchObject({
      code: 'invalid-argument',
    });
    await expect(memberViewHandler(call('admin', { uid: 'nobody' }), deps)).rejects.toMatchObject({
      code: 'not-found',
    });
  });
});
