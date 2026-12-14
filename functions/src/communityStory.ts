/**
 * "Tribe verbindet." (Trello 6b1933de): the member's personal sharing card.
 *
 * createCommunityStoryCard (callable): the author of `community_stories/{storyId}` asks
 * for the card after submitting. The server renders it (so the profile photo is loaded
 * here, without CORS trouble, only from allowed hosts, with a timeout and the logo as
 * fallback), stores it under users/{uid}/ with a download token and writes `cardPath`
 * into the story. The JPEG also goes back to the browser (base64) for the preview,
 * download and system share sheet. Nothing is posted anywhere.
 *
 * onCommunityStoryDeleted (trigger): deleting a story (by its author, by staff, or by
 * "Konto löschen") removes its card from Storage.
 *
 * onCommunityStoryWrittenMirrorPublic (trigger, Trello 6b1fe046): keeps the public copy
 * `public_stories/{storyId}` for the ticker on the start page in step. Approved + platform
 * consent -> the copy is written (no uid, no photo, no consents); rejected, consent
 * withdrawn or deleted -> the copy is removed. scripts/backfill-public-stories.mjs seeds
 * the copies of reports approved before the trigger existed.
 */
import { randomUUID } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentDeleted, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { appCheckOptions, logMissingAppCheck } from './appCheck';
import { enforceRateLimit } from './rateLimit';
import { ALLOWED_ORIGINS } from './allowedOrigins';
import { regionNameOf, resolveRegionId } from './regions';
import {
  buildTribeCardModel,
  cardStoragePath,
  isAllowedCardPhotoUrl,
  isOwnCardPath,
  parseCardRequest,
  PUBLIC_STORIES_COLLECTION,
  publicStoryAction,
  type StoryDoc,
} from './communityStoryLogic';
import { renderTribeCard } from './instagram/instagramImage';

if (getApps().length === 0) {
  initializeApp();
}

export const COMMUNITY_STORIES_COLLECTION = 'community_stories';

const CARD_LIMIT = { maxAttempts: 10, windowMs: 10 * 60 * 1000 };
const PHOTO_TIMEOUT_MS = 5000;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Loads the profile photo. Only allowed hosts, no redirects (they could lead elsewhere),
 * images only, size-capped, aborted after the timeout. Any problem -> null (logo instead).
 */
export async function fetchCardPhoto(
  url: string | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = PHOTO_TIMEOUT_MS
): Promise<Buffer | null> {
  if (!url || !isAllowedCardPhotoUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { redirect: 'error', signal: controller.signal });
    if (!response.ok) return null;
    const type = response.headers.get('content-type') ?? '';
    if (!type.startsWith('image/')) return null;
    const length = Number(response.headers.get('content-length') ?? 0);
    if (length > PHOTO_MAX_BYTES) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length > PHOTO_MAX_BYTES ? null : buffer;
  } catch (err) {
    logger.info('Story card photo not loaded, using the logo', {
      reason: (err as Error)?.name ?? 'error',
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface StoredFile {
  save(data: Buffer, options: { contentType: string; metadata: unknown }): Promise<unknown>;
}

export interface CardDeps {
  readStory(storyId: string): Promise<StoryDoc | null>;
  activeRegionCount(): Promise<number>;
  fetchPhoto(url: string | null): Promise<Buffer | null>;
  render(model: ReturnType<typeof buildTribeCardModel>, photo: Buffer | null): Promise<Buffer>;
  bucketName: string;
  file(path: string): StoredFile;
  setCardPath(storyId: string, path: string): Promise<void>;
  token?: () => string;
  enforceRateLimit?: typeof enforceRateLimit;
}

export interface CardRequest {
  auth?: { uid?: string } | null;
  data?: unknown;
  rawRequest?: unknown;
}

export function downloadUrl(bucketName: string, path: string, token: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(
    path
  )}?alt=media&token=${token}`;
}

export async function createCommunityStoryCardHandler(
  request: CardRequest,
  deps: CardDeps
): Promise<{ cardPath: string; url: string; image: string }> {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const parsed = parseCardRequest(request.data);
  if (!parsed) throw new HttpsError('invalid-argument', 'storyId is required.');
  (deps.enforceRateLimit ?? enforceRateLimit)(request as never, 'communityStoryCard', CARD_LIMIT);

  const story = await deps.readStory(parsed.storyId);
  // Same answer for "missing" and "someone else's": do not reveal other stories.
  if (!story || story.uid !== uid) throw new HttpsError('not-found', 'Story not found.');

  // Dark launch: a region name only with two or more active regions.
  const regionName =
    (await deps.activeRegionCount()) >= 2 ? regionNameOf(resolveRegionId(story)) : null;
  const model = buildTribeCardModel(story, { regionName });
  const photo = model.photoURL ? await deps.fetchPhoto(model.photoURL) : null;
  const jpeg = await deps.render(model, photo);

  const path = cardStoragePath(uid, parsed.storyId);
  const token = (deps.token ?? randomUUID)();
  await deps.file(path).save(jpeg, {
    contentType: 'image/jpeg',
    metadata: { metadata: { firebaseStorageDownloadTokens: token } },
  });
  await deps.setCardPath(parsed.storyId, path);
  // The bytes go back too: the browser needs them for "Teilen" (navigator.share with a
  // file) and the download, and fetching the Storage URL from the page would need CORS.
  return {
    cardPath: path,
    url: downloadUrl(deps.bucketName, path, token),
    image: jpeg.toString('base64'),
  };
}

function firebaseCardDeps(): CardDeps {
  const db = getFirestore();
  const bucket = getStorage().bucket();
  return {
    async readStory(storyId) {
      const snap = await db.collection(COMMUNITY_STORIES_COLLECTION).doc(storyId).get();
      return snap.exists ? (snap.data() as StoryDoc) : null;
    },
    async activeRegionCount() {
      try {
        const snap = await db.collection('regions').where('active', '==', true).get();
        return snap.size;
      } catch (err) {
        logger.warn('Could not read active regions for the story card', { err });
        return 1;
      }
    },
    fetchPhoto: (url) => fetchCardPhoto(url),
    render: (model, photo) => renderTribeCard(model, photo),
    bucketName: bucket.name,
    file: (path) => bucket.file(path) as never,
    async setCardPath(storyId, path) {
      await db.collection(COMMUNITY_STORIES_COLLECTION).doc(storyId).update({ cardPath: path });
    },
  };
}

export const createCommunityStoryCard = onCall(
  {
    region: 'europe-west3',
    cors: ALLOWED_ORIGINS,
    memory: '1GiB',
    timeoutSeconds: 60,
    ...appCheckOptions(),
  },
  (request) => {
    logMissingAppCheck('createCommunityStoryCard', request);
    return createCommunityStoryCardHandler(request, firebaseCardDeps());
  }
);

export const onCommunityStoryDeleted = onDocumentDeleted(
  { document: `${COMMUNITY_STORIES_COLLECTION}/{storyId}`, region: 'europe-west3' },
  async (event) => {
    const data = event.data?.data();
    const storyId = event.params.storyId;
    if (!data || !isOwnCardPath(data.cardPath, data.uid, storyId)) return;
    try {
      await getStorage().bucket().file(data.cardPath).delete({ ignoreNotFound: true });
    } catch (err) {
      logger.warn('Could not delete story card', { storyId, err });
    }
  }
);

export const onCommunityStoryWrittenMirrorPublic = onDocumentWritten(
  { document: `${COMMUNITY_STORIES_COLLECTION}/{storyId}`, region: 'europe-west3' },
  async (event) => {
    const storyId = event.params.storyId;
    const after = event.data?.after.exists ? (event.data.after.data() as StoryDoc) : null;
    const action = publicStoryAction(after);
    const ref = getFirestore().collection(PUBLIC_STORIES_COLLECTION).doc(storyId);
    if (action.type === 'delete') {
      // Deleting a missing doc is a no-op, so pending / never-public reports cost one write.
      await ref.delete();
      return;
    }
    await ref.set({
      ...action.data,
      approvedAt: action.data.approvedAt ?? FieldValue.serverTimestamp(),
    });
  }
);
