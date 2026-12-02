import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { initializeApp, getApps } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { handleEventUpdate, type FeedPostState } from './instagram/instagramPostUpdate';
import { lookupTagHandles } from './instagramDeps';

if (getApps().length === 0) {
  initializeApp();
}

// Marks a published feed post as outdated when its event is edited (new caption
// for the manual edit in the review tab). A comment for date, time, place or a
// cancellation is only prepared here; markInstagramPostUpdated writes it once a
// moderator clicked "Erledigt". Logic and tests:
// instagram/instagramPostUpdate.ts, tests/lib/instagramPostUpdate.spec.ts.
export const onEventUpdatedInstagramPostUpdate = onDocumentUpdated(
  {
    region: 'europe-west3',
    document: 'events/{eventId}',
  },
  async (event) => {
    const eventId = typeof event.params.eventId === 'string' ? event.params.eventId : '';
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!eventId || !before || !after) return;
    const db = getFirestore();
    const posts = db.collection('instagram_posts');

    const outcome = await handleEventUpdate(
      {
        async getPost(postId) {
          const snap = await posts.doc(postId).get();
          return snap.exists ? ((snap.data() ?? {}) as FeedPostState) : null;
        },
        async updatePost(postId, patch) {
          await posts.doc(postId).update({ ...patch, updatedAt: FieldValue.serverTimestamp() });
        },
        getTagHandles: (ev) => lookupTagHandles(db, ev),
        log: (message, data) => logger.info(message, data),
      },
      eventId,
      before,
      after
    );
    if (outcome !== 'ignored' && outcome !== 'no-post') {
      logger.info('Instagram post update processed', { eventId, outcome });
    }
  }
);
