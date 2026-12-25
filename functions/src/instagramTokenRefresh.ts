import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  getInstagramAccessToken,
  refreshInstagramToken,
  type StoredToken,
} from './instagram/instagramToken';
import { checkInstagramTokens, type TokenCheckTarget } from './instagram/instagramTokenCheck';
import { sanitizeError } from './instagram/instagramPublish';
import { notifyAdmins, ADMIN_MAIL_SECRETS } from './adminNotify';
import { readStoredInstagramToken } from './instagramTokenStore';
import { refreshRegionAccounts, regionAccountDocId } from './instagram/instagramRegionAccounts';
import { buildRegionRefreshDeps } from './instagramRegionStore';
import { runsInstagramTokenJobs } from './instagram/instagramEnvironment';

if (getApps().length === 0) {
  initializeApp();
}

const IG_ACCESS_TOKEN = defineSecret('IG_ACCESS_TOKEN');

const REGION = 'europe-west3';

/** Vorarlberg (the token used for posting) plus every enabled, unexpired region. */
async function buildCheckTargets(db: Firestore, secretToken: string): Promise<TokenCheckTarget[]> {
  const target = (
    regionId: string,
    accessToken: string,
    statusPath: string,
    howToFix: string
  ): TokenCheckTarget => ({
    regionId,
    accessToken,
    howToFix,
    readError: async () => (await db.doc(statusPath).get()).get('tokenRefreshError') ?? null,
    writeError: async (error) => {
      await db.doc(statusPath).set({ tokenRefreshError: error }, { merge: true });
    },
  });

  const targets: TokenCheckTarget[] = [];
  const legacyToken = await getInstagramAccessToken({
    secretToken,
    readStoredToken: () => readStoredInstagramToken(db),
  });
  if (legacyToken) {
    targets.push(
      target(
        'vorarlberg',
        legacyToken,
        'app_settings/instagram',
        'Neuen Token erzeugen, als Secret IG_ACCESS_TOKEN hinterlegen, das Dokument instagram_private/token löschen und die Functions neu deployen.'
      )
    );
  }
  const now = Date.now();
  for (const account of await buildRegionRefreshDeps(db).listAccounts()) {
    // Expired tokens are already reported by the refresh above.
    if (!account.enabled || !account.expiresAt || account.expiresAt.getTime() <= now) continue;
    targets.push(
      target(
        account.regionId,
        account.accessToken,
        `instagram_private/${regionAccountDocId(account.regionId)}`,
        `Neuen Token erzeugen und speichern:\npbpaste | node scripts/instagram-set-region-account.mjs ${account.regionId}`
      )
    );
  }
  return targets;
}

export const refreshInstagramTokenJob = onSchedule(
  {
    region: REGION,
    // Daily: validity check; the token is only refreshed once < 30 days are left.
    schedule: 'every day 04:00',
    timeZone: 'Europe/Vienna',
    secrets: [IG_ACCESS_TOKEN, ...ADMIN_MAIL_SECRETS],
  },
  async () => {
    if (!runsInstagramTokenJobs(process.env)) {
      logger.info('Instagram token job skipped: not the production project', {
        project: process.env.GCLOUD_PROJECT,
      });
      return;
    }
    const db = getFirestore();
    const secretToken = IG_ACCESS_TOKEN.value();
    try {
      const outcome = await refreshInstagramToken({
        fetch,
        secretToken,
        readStoredToken: () => readStoredInstagramToken(db),
        async saveToken(token: StoredToken) {
          await db.doc('instagram_private/token').set({
            accessToken: token.accessToken,
            expiresAt: Timestamp.fromDate(token.expiresAt),
            refreshedAt: token.refreshedAt ? Timestamp.fromDate(token.refreshedAt) : null,
          });
        },
        async writeStatus(patch) {
          const data: Record<string, unknown> = {};
          if (patch.tokenExpiresAt) data.tokenExpiresAt = Timestamp.fromDate(patch.tokenExpiresAt);
          if (patch.tokenRefreshedAt) {
            data.tokenRefreshedAt = Timestamp.fromDate(patch.tokenRefreshedAt);
          }
          if (patch.tokenRefreshError !== undefined) {
            data.tokenRefreshError = patch.tokenRefreshError;
          }
          await db.doc('app_settings/instagram').set(data, { merge: true });
        },
        notifyAdmins,
        log: (message, data) => logger.info(message, data),
      });
      logger.info('Instagram token refresh job finished', { outcome });
    } catch (err) {
      logger.error('Instagram token refresh job crashed', {
        error: sanitizeError(err, [secretToken]),
      });
    }
    // Regional accounts (instagram_private/region_{id}); never affects the
    // Vorarlberg refresh above and a failing region never stops the others.
    try {
      const regional = await refreshRegionAccounts(buildRegionRefreshDeps(db));
      logger.info('Instagram regional token refresh finished', { regional });
    } catch (err) {
      logger.error('Instagram regional token refresh crashed', { error: sanitizeError(err) });
    }
    // A token can be invalidated long before it expires; ask Instagram.
    try {
      const checked = await checkInstagramTokens(
        {
          fetch,
          notifyAdmins,
          log: (message, data) => logger.info(message, data),
        },
        await buildCheckTargets(db, secretToken)
      );
      logger.info('Instagram token check finished', { checked });
    } catch (err) {
      logger.error('Instagram token check crashed', {
        error: sanitizeError(err, [secretToken]),
      });
    }
  }
);
