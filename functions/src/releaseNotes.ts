import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { initializeApp, getApps } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { getAdminEmails } from './adminEmails';
import { ADMIN_MAIL_SECRETS } from './adminNotify';
import {
  MAILGUN_API_KEY,
  MAILGUN_DOMAIN,
  MAILGUN_EU_BASE,
  MAILGUN_FROM,
  MAILGUN_REPLY_TO,
  isMailgunDryRun,
  sendMailgunMessage,
} from './mailgun';
import { projectSiteOrigin } from './siteOrigin';
import {
  RELEASE_NOTES_COLLECTION,
  buildBackfillMail,
  buildWeeklyMail,
  isAuthorized,
  releaseNotesLink,
  sendToEach,
  validateIngestRequest,
  type MailContent,
  type MailResult,
  type ReleaseNoteReport,
} from './releaseNotesLogic';

if (getApps().length === 0) {
  initializeApp();
}

/** Bearer token of the weekly release-notes routine (docs/release-notes.md). */
const RELEASE_NOTES_TOKEN = defineSecret('RELEASE_NOTES_TOKEN');

const REGION = 'europe-west3';

async function sendReleaseMail(mail: MailContent): Promise<MailResult & { dryRun?: boolean }> {
  const recipients = await getAdminEmails();
  if (isMailgunDryRun(process.env)) {
    logger.info('MAILGUN dry-run: would send release notes', {
      subject: mail.subject,
      recipients: recipients.length,
    });
    return { sentTo: [], failed: [], dryRun: true };
  }
  const apiKey = MAILGUN_API_KEY.value();
  const domain = MAILGUN_DOMAIN.value();
  const from = MAILGUN_FROM.value();
  if (!apiKey || !domain || !from) {
    logger.error('Mailgun secrets are not configured; release notes not mailed');
    return {
      sentTo: [],
      failed: recipients.map((email) => ({
        email,
        error: 'E-Mail-Versand ist nicht eingerichtet',
      })),
    };
  }
  return sendToEach(recipients, (to) =>
    sendMailgunMessage(MAILGUN_EU_BASE, {
      apiKey,
      domain,
      from,
      to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      replyTo: MAILGUN_REPLY_TO.value() || undefined,
    })
  );
}

function reportDoc(report: ReleaseNoteReport, backfilled: boolean) {
  return {
    weekId: report.weekId,
    weekEnding: report.weekEnding,
    periodStart: Timestamp.fromDate(report.periodStart),
    periodEnd: Timestamp.fromDate(report.periodEnd),
    summary: report.summary,
    items: report.items,
    empty: report.empty,
    backfilled,
    mail: { sentTo: [], failed: [] },
    createdAt: FieldValue.serverTimestamp(),
  };
}

/**
 * Endpoint of the weekly release-notes routine (docs/release-notes.md).
 * GET: `{ hasAny }`, whether any report exists (the look back runs only when
 * not). POST: stores one week (`mode: 'weekly'`) and mails it to every
 * Super-Admin, or stores the weeks of the one-time look back
 * (`mode: 'backfill'`) with a single summary mail. Every call needs
 * `Authorization: Bearer <RELEASE_NOTES_TOKEN>`.
 */
export const ingestReleaseNote = onRequest(
  {
    region: REGION,
    secrets: [RELEASE_NOTES_TOKEN, ...ADMIN_MAIL_SECRETS],
    cors: false,
    maxInstances: 1,
    timeoutSeconds: 120,
  },
  async (req, res) => {
    if (!isAuthorized(req.get('authorization'), RELEASE_NOTES_TOKEN.value())) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const db = getFirestore();
    const collection = db.collection(RELEASE_NOTES_COLLECTION);

    if (req.method === 'GET') {
      const latest = await collection.orderBy('periodEnd', 'desc').limit(1).get();
      res.json({ hasAny: !latest.empty, latestWeekId: latest.docs[0]?.id ?? null });
      return;
    }
    if (req.method !== 'POST') {
      res.set('Allow', 'GET, POST').status(405).json({ error: 'method-not-allowed' });
      return;
    }

    const parsed = validateIngestRequest(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: 'invalid-argument', message: parsed.error });
      return;
    }
    const { value, redactions } = parsed;
    const link = releaseNotesLink(projectSiteOrigin());

    if (value.mode === 'weekly') {
      const report = value.reports[0];
      const ref = collection.doc(report.weekId);
      try {
        // create(): one report per week; a retry must not mail twice.
        await ref.create(reportDoc(report, false));
      } catch (err) {
        if ((err as { code?: number }).code === 6) {
          res.status(409).json({ error: 'already-exists', weekId: report.weekId });
          return;
        }
        throw err;
      }
      const mail = await sendReleaseMail(buildWeeklyMail(report, link));
      await ref.update({ mail });
      logger.info('release note stored', {
        weekId: report.weekId,
        items: report.items.length,
        sent: mail.sentTo.length,
        failed: mail.failed.length,
        redactions,
      });
      res.json({ ok: true, weekIds: [report.weekId], mail, redactions });
      return;
    }

    // Backfill: only once, while there is no report at all.
    const existing = await collection.limit(1).get();
    if (!existing.empty) {
      res.status(409).json({ error: 'already-exists', message: 'reports exist; no look back' });
      return;
    }
    const batch = db.batch();
    for (const report of value.reports) {
      batch.create(collection.doc(report.weekId), reportDoc(report, true));
    }
    await batch.commit();
    const mail = await sendReleaseMail(buildBackfillMail(value.overview, link));
    // The hint about failed addresses sits on the newest report (top of the tab).
    await collection.doc(value.reports[0].weekId).update({ mail });
    const weekIds = value.reports.map((r) => r.weekId);
    logger.info('release notes backfilled', {
      weeks: weekIds.length,
      sent: mail.sentTo.length,
      failed: mail.failed.length,
      redactions,
    });
    res.json({ ok: true, weekIds, mail, redactions });
  }
);
