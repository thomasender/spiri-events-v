import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { ALLOWED_ORIGINS } from './allowedOrigins';
import { appCheckOptions, logMissingAppCheck } from './appCheck';
import { logger } from 'firebase-functions';
import {
  MOLLIE_API_KEY,
  MIN_DONATION_AMOUNT,
  createMollieCustomer,
  isValidDonationAmount,
  resolveAppBaseUrl,
  startMolliePaymentCheckout,
  startMollieSubscriptionCheckout,
} from './mollie';
import { describeError, reportPaymentFailure } from './paymentAlerts';
import {
  donationCurrencyForRegion,
  donationRegionId,
  sanitizeDonorComment,
} from './mollieWebhookLogic';
import {
  onEventStatusChanged,
  onEventCreated,
  onAdminMessageCreated,
  onFeedbackCreated,
} from './notifications';
import { enforceRateLimit, RATE_LIMIT_PRESETS } from './rateLimit';

const REGION = 'europe-west3';

// Shown to the donor; the raw Mollie error goes to the logs and Verwaltung.
const DONATION_START_FAILED_MESSAGE =
  'Die Spende konnte gerade nicht gestartet werden. Bitte versuche es später erneut.';

interface CreateDonationRequest {
  amount: number;
  name?: string | null;
  displayOnConsent?: boolean;
  comment?: unknown;
  regionId?: unknown;
}

// The public comment only travels with the consent to appear on the donor
// list. Cleaned and capped at 140 characters, which also keeps the Mollie
// metadata (about 1 kB per payment) well within its limit.
function donorCommentFor(data: CreateDonationRequest): string | null {
  return data.displayOnConsent === true ? sanitizeDonorComment(data.comment) : null;
}

function assertValidAmount(amount: unknown): asserts amount is number {
  if (!isValidDonationAmount(amount)) {
    throw new HttpsError(
      'invalid-argument',
      `amount must be a number of at least ${MIN_DONATION_AMOUNT.toFixed(2)}`
    );
  }
}

function assertApiKey(value: string | undefined): asserts value is string {
  if (!value) {
    logger.error('MOLLIE_API_KEY secret is not configured');
    throw new HttpsError('internal', 'payment provider is not configured');
  }
}

export const createMollieSubscription = onCall(
  {
    region: REGION,
    secrets: [MOLLIE_API_KEY],
    cors: ALLOWED_ORIGINS,
    ...appCheckOptions(),
  },
  async (request) => {
    logMissingAppCheck('createMollieSubscription', request);
    enforceRateLimit(request, 'donation', RATE_LIMIT_PRESETS.donation);
    const data = (request.data ?? {}) as CreateDonationRequest;
    assertValidAmount(data.amount);

    const apiKey = MOLLIE_API_KEY.value();
    assertApiKey(apiKey);

    const regionId = donationRegionId(data.regionId);
    const currency = donationCurrencyForRegion(regionId);

    try {
      const customer = await createMollieCustomer(apiKey, {
        name: data.name ?? null,
        displayOnConsent: Boolean(data.displayOnConsent),
      });
      const checkout = await startMollieSubscriptionCheckout(apiKey, {
        customerId: customer.id,
        amount: data.amount,
        appBaseUrl: resolveAppBaseUrl(request),
        name: data.name ?? null,
        displayOnConsent: Boolean(data.displayOnConsent),
        comment: donorCommentFor(data),
        regionId,
        currency,
      });
      return checkout;
    } catch (err) {
      logger.error('Mollie monthly donation start failed', { error: describeError(err) });
      await reportPaymentFailure({
        step: 'monatliche-spende-start',
        error: err,
        amount: data.amount,
        currency,
        pageUrl: `${resolveAppBaseUrl(request)}/spenden`,
      });
      throw new HttpsError('unavailable', DONATION_START_FAILED_MESSAGE);
    }
  }
);

export const createMolliePayment = onCall(
  {
    region: REGION,
    secrets: [MOLLIE_API_KEY],
    cors: ALLOWED_ORIGINS,
    ...appCheckOptions(),
  },
  async (request) => {
    logMissingAppCheck('createMolliePayment', request);
    enforceRateLimit(request, 'donation', RATE_LIMIT_PRESETS.donation);
    const data = (request.data ?? {}) as CreateDonationRequest;
    assertValidAmount(data.amount);

    const apiKey = MOLLIE_API_KEY.value();
    assertApiKey(apiKey);

    const regionId = donationRegionId(data.regionId);
    const currency = donationCurrencyForRegion(regionId);

    try {
      const checkout = await startMolliePaymentCheckout(apiKey, {
        amount: data.amount,
        appBaseUrl: resolveAppBaseUrl(request),
        name: data.name ?? null,
        displayOnConsent: Boolean(data.displayOnConsent),
        comment: donorCommentFor(data),
        regionId,
        currency,
      });
      return checkout;
    } catch (err) {
      logger.error('Mollie one-time payment creation failed', { error: describeError(err) });
      await reportPaymentFailure({
        step: 'einmalige-spende-start',
        error: err,
        amount: data.amount,
        currency,
        pageUrl: `${resolveAppBaseUrl(request)}/spenden`,
      });
      throw new HttpsError('unavailable', DONATION_START_FAILED_MESSAGE);
    }
  }
);

export { mollieWebhook } from './mollieWebhook';
export { processMollieWebhook, handlePaidPayment } from './mollieWebhook';

export {
  onEventStatusChanged,
  onEventCreated,
  onAdminMessageCreated,
  onFeedbackCreated,
} from './notifications';
export { onEventWriteTriggerBuild, onRegionWriteTriggerBuild } from './triggerBuild';
export { onEventCreatedEnsureUniqueSlug } from './eventSlugUniqueness';
export { scheduledBuildTrigger } from './scheduledBuildTrigger';
export { ingestReleaseNote } from './releaseNotes';
export { syncMollieInvoices } from './mollieInvoices';
export { sendVerificationEmail } from './sendVerificationEmail';
export { sendPasswordResetEmailFn } from './sendPasswordResetEmail';
export { checkEmailAvailability } from './checkEmailAvailability';
export { adminListMembers, adminUpdateMember, adminGetMemberView } from './adminMembers';
export { adminSendBroadcastDm } from './adminBroadcast';
export { getSuperAdminContacts } from './superAdminContacts';
export {
  submitModeratorApplication,
  remindOpenModeratorApplications,
} from './moderatorApplication';
export { adminSetRegionModerator, adminListRegionModerators } from './adminModerators';
export {
  adminCreateModeratorInvite,
  adminListModeratorInvites,
  adminRevokeModeratorInvite,
  getModeratorInvite,
  acceptModeratorInvite,
  inviteModeratorApplicant,
} from './moderatorInvites';
export { adminSetRegionActive, adminListRegionActivation } from './adminRegions';
export { importAcceptCandidate, importRejectCandidate } from './eventImportAdmin';
export {
  claimCuratedEvents,
  approveClaimRequest,
  listMyClaimableEvents,
  findCuratedMatches,
} from './eventImportClaim';
export { adminAnalyticsReport } from './adminAnalytics';
export { adminFunFacts } from './adminFunFacts';
export { adminMailgunUsage } from './adminMailgun';
export { onEventApprovedPostToInstagram } from './instagramPostOnApproval';
export { onEventUpdatedInstagramPostUpdate } from './instagramPostUpdate';
export { onEventApprovedCount } from './approvedEventsCounter';
export { onChristmasRegistrationWritten } from './christmasBringList';
export { adminSendChristmasChecklist } from './christmasChecklistNotify';
export { instagramWeeklyCarousel } from './instagramWeeklyCarousel';
export { instagramEventStories, instagramMorningStories } from './instagramStories';
export { calendarFeed } from './calendarFeed';
export {
  publicEvents,
  onEventWriteBumpEventsVersion,
  onListingWriteBumpEventsVersion,
  onRegionWriteBumpEventsVersion,
} from './publicEvents';
export { getCalendarFeedToken } from './calendarFeedToken';
export { refreshInstagramTokenJob } from './instagramTokenRefresh';
export { onInstagramRegionAccountEnabled } from './instagramRegionBackfill';
export { instagramRegionLaunchDrip } from './instagramRegionLaunch';
export {
  adminRetryInstagramPost,
  adminBackfillInstagramRegion,
  adminSkipInstagramPost,
  adminArchiveInstagramPost,
  adminPreviewWeeklyCarousels,
  adminPostWeeklyCarousels,
  adminPostDailyStory,
  markInstagramPostUpdated,
} from './instagramAdmin';
export { purgeExpiredEvents } from './purgeExpiredEvents';
export { onEventCancelledNotifyFavorites } from './eventCancellationNotify';
export { getEventFavoriteCount } from './eventFavoriteCount';
export { submitEventRegistration } from './eventRegistration';
export { magicImport } from './magicImport';
export {
  onEventUpdatedWriteRevision,
  onEventCreatedWriteModerationLog,
  onEventDeletedWriteModerationLog,
} from './eventRevisionTrigger';
export {
  purgeChatMessages,
  onChatReportCreated,
  onDmReportCreated,
  onLagerfeuerMention,
  onKerzenraumMention,
  onDirectMessageMailNotify,
  onKerzenraumMailNotify,
} from './chat';
export {
  createPreviewLink,
  getImportPreview,
  submitImportConsent,
  sendOutreachMail,
  importDeclineOrganizer,
  importRecordMailConsent,
  mailgunOutreachWebhook,
  purgeExpiredImportData,
} from './importConsentFunctions';
export {
  createCommunityStoryCard,
  onCommunityStoryDeleted,
  onCommunityStoryWrittenMirrorPublic,
} from './communityStory';
