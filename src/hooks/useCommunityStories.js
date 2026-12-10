import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { callable, db } from '../lib/firebase';
import { buildStoryDoc, nextStoryLimit, MAX_STORY_TEXT_LENGTH } from '../utils/communityStories';
import { REGION_SLUGS } from '../utils/regions';

// "Tribe verbindet." (Trello 6b1933de). Data: `community_stories/{id}` + the rate-limit
// marker `community_story_limits/{uid}` (firestore.rules); the card comes from the callable
// createCommunityStoryCard (functions/src/communityStory.ts).

export const COMMUNITY_STORIES = 'community_stories';
const LIMITS = 'community_story_limits';

const byNewest = (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);

/** Saves a new report (status 'pending'). Returns the new id. */
export async function submitCommunityStory(fields) {
  const story = buildStoryDoc(fields);
  const limitRef = doc(db, LIMITS, story.uid);
  const prev = await getDoc(limitRef).catch(() => null);
  const { day, count } = nextStoryLimit(prev?.exists() ? prev.data() : null, Date.now());
  const storyRef = doc(collection(db, COMMUNITY_STORIES));
  const batch = writeBatch(db);
  batch.set(limitRef, { lastStoryAt: serverTimestamp(), day, count });
  batch.set(storyRef, { ...story, createdAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (err) {
    if (err?.code === 'permission-denied') {
      throw new Error(
        'Du hast gerade schon eine Erfahrung geteilt. Bitte warte einen Moment und versuche es dann noch einmal.'
      );
    }
    throw err;
  }
  return storyRef.id;
}

/**
 * Renders the sharing card on the server. Resolves to { cardPath, url, blob }: the blob
 * (JPEG) is what the preview, the download and the share sheet use.
 */
export async function requestStoryCard(storyId) {
  const result = await callable('createCommunityStoryCard')({ storyId });
  const { url, cardPath, image } = result?.data ?? {};
  if (typeof url !== 'string' || !url || typeof image !== 'string' || !image) {
    throw new Error('No card');
  }
  const bytes = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
  return { url, cardPath, blob: new Blob([bytes], { type: 'image/jpeg' }) };
}

/** Deletes a report; its card in Storage is removed by the server (onCommunityStoryDeleted). */
export async function deleteCommunityStory(storyId) {
  await deleteDoc(doc(db, COMMUNITY_STORIES, storyId));
}

/** The author withdraws both consents (nothing is published any more). */
export async function withdrawStoryConsents(storyId) {
  await updateDoc(doc(db, COMMUNITY_STORIES, storyId), {
    consentPlatform: false,
    consentInstagram: false,
  });
}

/** The signed-in member's own reports, newest first. */
export function useMyCommunityStories(uid) {
  const [state, setState] = useState({ uid: null, items: [], loading: true, error: null });

  useEffect(() => {
    if (!uid) return undefined;
    const q = query(collection(db, COMMUNITY_STORIES), where('uid', '==', uid));
    return onSnapshot(
      q,
      (snap) =>
        setState({
          uid,
          items: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byNewest),
          loading: false,
          error: null,
        }),
      (error) => {
        console.warn('useMyCommunityStories error:', error);
        setState({ uid, items: [], loading: false, error });
      }
    );
  }, [uid]);

  if (!uid) return { items: [], loading: false, error: null };
  return state.uid === uid ? state : { items: [], loading: true, error: null };
}

/**
 * Query constraints for the admin tab "Erfahrungen": Super-Admins see every report,
 * a Regions-Moderator:in only those of her regions (the rules require the `in` filter).
 * null = nothing to read.
 */
export function storyAdminQuerySpec(access) {
  if (access?.isSuperAdmin) return { orderByCreated: true, regionIds: null };
  const ids = (access?.isRegionModerator ? access.moderatorRegionIds : []).filter((id) =>
    REGION_SLUGS.includes(id)
  );
  // Firestore allows at most 30 values in an `in` filter.
  return ids.length ? { orderByCreated: false, regionIds: ids.slice(0, 30) } : null;
}

export function useCommunityStoriesAdmin(access, uid) {
  const [state, setState] = useState({ items: [], loading: true, error: null });
  const spec = storyAdminQuerySpec(access);
  const specKey = spec ? `${spec.orderByCreated}:${(spec.regionIds ?? []).join(',')}` : '';

  useEffect(() => {
    if (!specKey) {
      setState({ items: [], loading: false, error: null });
      return undefined;
    }
    const [ordered, ids] = specKey.split(':');
    const ref = collection(db, COMMUNITY_STORIES);
    const q =
      ordered === 'true'
        ? query(ref, orderBy('createdAt', 'desc'))
        : query(ref, where('regionId', 'in', ids.split(',')));
    return onSnapshot(
      q,
      (snap) =>
        setState({
          items: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byNewest),
          loading: false,
          error: null,
        }),
      (error) => {
        console.warn('useCommunityStoriesAdmin error:', error);
        setState({ items: [], loading: false, error });
      }
    );
  }, [specKey]);

  const review = useCallback(
    async (storyId, changes) => {
      const update = {
        reviewedBy: uid,
        reviewedAt: serverTimestamp(),
      };
      if (changes.status) update.status = changes.status;
      if (typeof changes.text === 'string') {
        update.text = changes.text.trim().slice(0, MAX_STORY_TEXT_LENGTH);
      }
      await updateDoc(doc(db, COMMUNITY_STORIES, storyId), update);
    },
    [uid]
  );

  return { ...state, review };
}
