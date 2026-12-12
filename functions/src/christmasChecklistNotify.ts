/**
 * One-off: sends the Mitbringliste of the Tribe-Weihnachtsfeier to every member as a private
 * message (from the calling Super-Admin's own account, through the normal Sammelnachricht
 * logic, so blocks / "keine Privatnachrichten" / unverified addresses are skipped as usual)
 * and as one Web Push to every device that switched push on. Triggered by a Super-Admin
 * from the admin tab "Weihnachtsfeier". Idempotent: the DM per request id, the push through
 * a marker doc. Refused once the party has started.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { appCheckOptions, logMissingAppCheck } from './appCheck';
import { ALLOWED_ORIGINS } from './allowedOrigins';
import { assertSuperAdmin, readRoleDoc } from './staffRoles';
import { broadcastDeps, sendBroadcastHandler } from './adminBroadcast';
import { BROADCAST_MAX_RECIPIENTS, chunk, type BroadcastSkipCounts } from './adminBroadcastLogic';
import { firestorePushDeps, sendPushToUids } from './push';

/** Sunday 13 Dec 2026, 14:00 Vienna time (UTC+1). */
export const CHRISTMAS_CHECKLIST_END_MS = Date.UTC(2026, 11, 13, 13, 0, 0);
export const CHRISTMAS_CHECKLIST_PUSH_MARKER = 'site_pages/weihnachtsfeier/summary/checklistPush';

export const CHRISTMAS_CHECKLIST_ITEMS = [
  'Das Essen, das du eingetragen hast',
  'Deine eigenen Getränke',
  'Einen Teller oder eine Schüssel',
  'Ein Glas oder eine Trinkflasche',
  'Dein Besteck',
  'Eine Matte oder eine Decke zum Draufsitzen (zur Sicherheit, weil wir erfreulicherweise mehr Leute sind)',
];

/** The message as rich text (the server sanitises it again). */
export function christmasChecklistHtml(): string {
  const items = CHRISTMAS_CHECKLIST_ITEMS.map((t) => `<li>${t}</li>`).join('');
  return (
    '<p><strong>Deine Mitbringliste für die Tribe-Weihnachtsfeier</strong></p>' +
    '<p>Wir sehen uns am Sonntag, 13. Dezember 2026, 14–18 Uhr in der Gelben Fabrik (Raum Sara), ' +
    'Widagasse 11, 6850 Dornbirn, und freuen uns sehr auf dich! Für den Überblick:</p>' +
    `<ul>${items}</ul>` +
    '<p>Alles Liebe, dein Tribe Team</p>'
  );
}

export const CHRISTMAS_CHECKLIST_PUSH = {
  title: 'Deine Mitbringliste für die Weihnachtsfeier',
  body: 'Tippe, um zu sehen, was du am Sonntag mitbringen sollst.',
  link: '/weihnachtsfeier',
  tag: 'xmas-checklist',
};

export interface ChristmasChecklistResult {
  dryRun: boolean;
  members: number;
  /** Private messages: would receive it (dry run) / received it. */
  dmSent: number;
  dmSkipped: number;
  dmSkipReasons: BroadcastSkipCounts;
  dmError: string | null;
  /** Push: devices reached (0 on a dry run). */
  pushDevices: number;
  pushSent: number;
  pushAlreadySent: boolean;
}

export const adminSendChristmasChecklist = onCall(
  { region: 'europe-west3', cors: ALLOWED_ORIGINS, timeoutSeconds: 540, ...appCheckOptions() },
  async (request): Promise<ChristmasChecklistResult> => {
    logMissingAppCheck('adminSendChristmasChecklist', request);
    const senderUid = request.auth?.uid;
    await assertSuperAdmin(senderUid, readRoleDoc);
    if (Date.now() >= CHRISTMAS_CHECKLIST_END_MS) {
      throw new HttpsError('failed-precondition', 'Die Weihnachtsfeier hat schon begonnen.');
    }
    const dryRun = (request.data as { dryRun?: unknown } | null)?.dryRun === true;
    const db = getFirestore();

    const uids = (await db.collection('users').select().get()).docs.map((d) => d.id);
    const result: ChristmasChecklistResult = {
      dryRun,
      members: uids.length,
      dmSent: 0,
      dmSkipped: 0,
      dmSkipReasons: {},
      dmError: null,
      pushDevices: 0,
      pushSent: 0,
      pushAlreadySent: false,
    };

    // 1) Private message, in packets of the broadcast limit.
    const html = christmasChecklistHtml();
    for (const [i, recipientUids] of chunk(uids, BROADCAST_MAX_RECIPIENTS).entries()) {
      try {
        const r = await sendBroadcastHandler(
          {
            auth: { uid: senderUid },
            data: { recipientUids, html, dryRun, requestId: `xmas-checklist-${i}` },
          },
          broadcastDeps
        );
        result.dmSent += r.sent;
        result.dmSkipped += r.skipped;
        for (const [reason, n] of Object.entries(r.skipReasons)) {
          const key = reason as keyof BroadcastSkipCounts;
          result.dmSkipReasons[key] = (result.dmSkipReasons[key] ?? 0) + (n ?? 0);
        }
      } catch (err) {
        result.dmError = err instanceof HttpsError ? err.message : 'Unbekannter Fehler';
        logger.error('Christmas checklist DM failed', { packet: i, err });
      }
    }

    // 2) Push, once. The marker is claimed before sending, so a double click cannot send twice.
    if (!dryRun) {
      const markerRef = db.doc(CHRISTMAS_CHECKLIST_PUSH_MARKER);
      const claimed = await db.runTransaction(async (tx) => {
        if ((await tx.get(markerRef)).exists) return false;
        tx.set(markerRef, { at: FieldValue.serverTimestamp() });
        return true;
      });
      if (!claimed) {
        result.pushAlreadySent = true;
      } else {
        const push = await sendPushToUids(uids, CHRISTMAS_CHECKLIST_PUSH, firestorePushDeps());
        result.pushDevices = push.devices;
        result.pushSent = push.sent;
        logger.info('Christmas checklist push', { ...push });
      }
    }
    return result;
  }
);
