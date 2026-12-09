import { useState, useEffect, useMemo, useRef } from 'react';
import {
  collection,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  getFirestore,
  getDocs,
  arrayUnion,
  getDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { findUniqueSlug, resolveSlugForApproval } from '../lib/slug';
import { eventSlugPlace } from '../lib/slug-helpers';
import { BEZIRKE, ONLINE_LOCATION, pickEventRegionId, resolveRegionId } from '../utils/regions';
import { normalizeCurrency } from '../utils/currency';
import { deleteImageByUrl } from '../lib/imageUpload';
import { compareEventsByDateTime } from '../utils/eventSort';
import { watchSlowLoad } from '../utils/networkStatus';
import { useAuth } from './useAuth';
import { assertWritable, useViewAs } from './useViewAs';
import { auth } from '../lib/firebase';
import { getApp } from 'firebase/app';
import { ensureCategoryExists } from '../utils/ensureCategoryExists';
import { flushInstagramCropDrafts } from '../lib/instagramCropDrafts';
import { buildTrashUpdate, buildRestoreUpdate } from '../utils/trashUpdates';
import { getStaffAccess } from '../utils/staffRoles';
import { staffEventQuerySpecs, subscribeEventQueries } from '../lib/staffEventQueries';
import { buildPublicEventQueryPlan, queryPlanKey } from '../utils/regionQueries';
import { POSITION_SOURCE_FIELDS, positionFields } from '../lib/eventPosition';
import { useRegions } from './useRegions';
import { useReviewVisibility } from './useImportVisibility';
import { filterCuratedForReview } from '../utils/eventImport';
import { useRegion } from './useRegion';
import { useRegionMigrationComplete } from './useRegionMigrationMarker';

export const KATEGORIEN = [
  'Yoga',
  'Breathwork',
  'Meditation',
  'Tanz',
  'Singen',
  'Soundhealing',
  'Sonstiges',
];

export { BEZIRKE, ONLINE_LOCATION };

function normalizeCategory(event) {
  if (event.category) return event.category;
  if (Array.isArray(event.categories) && event.categories.length > 0) {
    return event.categories[0];
  }
  return 'Sonstiges';
}

function normalizeEvents(events) {
  return events.map((event) => {
    const isOnline = Boolean(event.isOnline);
    return {
      ...event,
      category: normalizeCategory(event),
      bezirk: isOnline ? '' : event.bezirk || '',
      isOnline,
      regionId: resolveRegionId(event),
      status: event.status || 'pending',
      organizer: event.organizer || { name: '', email: '' },
      kontakt: event.kontakt || '',
      registration: event.registration || '',
      priceCurrency: normalizeCurrency(event.priceCurrency),
    };
  });
}

export function useEvents(user) {
  const { regions: registry } = useRegions();
  // Inside "Ansicht als …" (read only) every write below is refused.
  const viewAs = useViewAs();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLoading(true);
    setEvents([]);

    if (!user) {
      setLoading(false);
      return;
    }

    const q = query(collection(db, 'events'), where('createdBy', '==', user.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const eventData = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        const normalized = normalizeEvents(eventData);
        normalized.sort(compareEventsByDateTime);
        setEvents(normalized);
        setLoading(false);
        setError(null);
      },
      (err) => {
        console.error('useEvents error:', err);
        setError(err.message);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [user]);

  // `eventId` (optional) is an id made beforehand (utils/eventId.js), so the
  // Titelbild can be uploaded before the event is written.
  const addEvent = async (eventData, status = 'pending', eventId = null) => {
    const slug = await findUniqueSlug(
      eventData.title,
      eventData.category,
      eventSlugPlace(eventData),
      eventData.date,
      user.uid
    );
    const regionId = pickEventRegionId(eventData.regionId);
    const data = {
      ...eventData,
      // Every new event carries its region (form value or the default).
      regionId,
      // ... and its position (Ort / Bezirk), for the radius filter.
      ...(await positionFields({ ...eventData, regionId }, registry)),
      slug,
      status,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    };
    if (!eventId) return addDoc(collection(db, 'events'), data);
    const ref = doc(db, 'events', eventId);
    await setDoc(ref, data);
    return ref;
  };

  const updateEvent = async (id, eventData) => {
    const ref = doc(db, 'events', id);
    // A new Ort / Bezirk / region moves the event on the map of the radius filter.
    const moves = POSITION_SOURCE_FIELDS.some((field) => field in eventData);
    return updateDoc(ref, {
      ...eventData,
      ...(moves ? await positionFields(eventData, registry) : {}),
      updatedAt: serverTimestamp(),
    });
  };

  const submitForReview = async (id) => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    const ref = doc(db, 'events', id);
    return updateDoc(ref, {
      status: 'pending',
      updatedAt: serverTimestamp(),
    });
  };

  const revertToDraft = async (id) => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    const ref = doc(db, 'events', id);
    return updateDoc(ref, {
      status: 'draft',
      updatedAt: serverTimestamp(),
    });
  };

  // Admin takes an approved event offline again: it goes back to the owner's
  // drafts. `unpublishedBy` lets the notification function skip the owner
  // email when an admin unpublishes their own event.
  const unpublishEvent = async (id) => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    const ref = doc(db, 'events', id);
    return updateDoc(ref, {
      status: 'draft',
      unpublishedBy: user.uid,
      unpublishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  };

  // Moves the event to the trash. `reason` is set when an admin deletes
  // another user's event; the notification function puts it in the owner's
  // "Dein Event wurde gelöscht" email.
  const deleteEvent = async (id, { reason } = {}) => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    const ref = doc(db, 'events', id);
    return updateDoc(ref, buildTrashUpdate(user?.uid, reason));
  };

  const restoreEvent = async (id) => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    const ref = doc(db, 'events', id);
    return updateDoc(ref, buildRestoreUpdate());
  };

  const permanentDeleteEvent = async (id) => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    const ref = doc(db, 'events', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const eventData = snap.data();
    if (eventData.imageUrl) {
      await deleteImageByUrl(eventData.imageUrl);
      await deleteImageByUrl(eventData.imageThumbUrl);
    }

    const messagesRef = collection(db, 'events', id, 'messages');
    const messagesSnapshot = await getDocs(messagesRef);
    await Promise.all(messagesSnapshot.docs.map((docSnap) => deleteDoc(docSnap.ref)));

    return deleteDoc(ref);
  };

  const duplicateEvent = async (sourceId) => {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    const sourceRef = doc(db, 'events', sourceId);
    const sourceSnap = await getDoc(sourceRef);
    if (!sourceSnap.exists()) {
      throw new Error('Event zum Duplizieren nicht gefunden');
    }
    const source = sourceSnap.data();
    const duplicatedTitle = `${source.title} (Kopie)`;
    const slug = await findUniqueSlug(
      duplicatedTitle,
      source.category || 'Sonstiges',
      eventSlugPlace(source),
      source.date,
      user.uid
    );
    const duplicateData = {
      title: duplicatedTitle,
      date: source.date,
      endDate: source.endDate || '',
      time: source.time || '',
      endTime: source.endTime || '',
      place: source.place || '',
      contribution: source.contribution || 'free',
      fee: source.fee ?? null,
      feeMax: source.feeMax ?? null,
      priceCurrency: normalizeCurrency(source.priceCurrency),
      firstSessionFree: source.firstSessionFree === true,
      description: source.description || '',
      link: source.link || '',
      recurrence: source.recurrence || 'none',
      recurrenceEndDate: source.recurrenceEndDate || '',
      customDates: Array.isArray(source.customDates) ? [...source.customDates] : [],
      customTimes:
        source.customTimes && typeof source.customTimes === 'object'
          ? { ...source.customTimes }
          : {},
      exceptionDates: [],
      category: source.category || 'Sonstiges',
      bezirk: source.bezirk || '',
      city: source.city || '',
      isOnline: Boolean(source.isOnline),
      regionId: pickEventRegionId(null, source),
      lat: source.lat ?? null,
      lng: source.lng ?? null,
      organizer: source.organizer
        ? { ...source.organizer }
        : { name: '', email: '', photoURL: null },
      kontakt: source.kontakt || '',
      kontaktMessenger: Array.isArray(source.kontaktMessenger) ? [...source.kontaktMessenger] : [],
      registration: source.registration || '',
      imageUrl: source.imageUrl || null,
      imageThumbUrl: source.imageThumbUrl || null,
      status: 'draft',
      slug,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    };
    const newRef = await addDoc(collection(db, 'events'), duplicateData);
    return newRef.id;
  };

  const guard =
    (fn) =>
    async (...args) => {
      assertWritable(viewAs);
      return fn(...args);
    };

  return {
    events,
    loading,
    addEvent: guard(addEvent),
    updateEvent: guard(updateEvent),
    deleteEvent: guard(deleteEvent),
    restoreEvent: guard(restoreEvent),
    permanentDeleteEvent: guard(permanentDeleteEvent),
    duplicateEvent: guard(duplicateEvent),
    submitForReview: guard(submitForReview),
    revertToDraft: guard(revertToDraft),
    unpublishEvent: guard(unpublishEvent),
    approveEvent: guard((eventId) => approveEventAsAdmin(eventId, user.uid)),
  };
}

const isMissingRegionId = (value) => value === undefined || value === null || value === '';

async function approveEventAsAdmin(eventId, adminUid) {
  // The Instagram post is rendered from the stored crop when the status flips
  // to approved: save a crop the reviewer adjusted but did not save yet.
  try {
    await flushInstagramCropDrafts(eventId);
  } catch (err) {
    console.warn('Saving the adjusted Instagram crop before approval failed:', err);
  }
  if (auth.currentUser) {
    await auth.currentUser.getIdToken(true);
  }
  const freshDb = getFirestore(getApp());
  const ref = doc(freshDb, 'events', eventId);

  const messagesRef = collection(freshDb, 'events', eventId, 'messages');
  const messagesSnapshot = await getDocs(messagesRef);
  await Promise.all(messagesSnapshot.docs.map((docSnap) => deleteDoc(docSnap.ref)));

  // Read the event first so we can ensure its category exists in the
  // registry before marking it approved. Done outside the update so a
  // missing/renamed category can't fail the approval transaction.
  const eventSnap = await getDoc(ref);
  const eventData = eventSnap.exists() ? eventSnap.data() : null;

  // Two events must never share a public URL: if another approved event
  // already owns this slug, the newly approved one gets a free variant.
  const slug = await resolveSlugForApproval(eventId, eventData?.slug);

  await updateDoc(ref, {
    ...(slug && slug !== eventData?.slug ? { slug } : {}),
    status: 'approved',
    approvedBy: adminUid,
    approvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // An event without regionId (written by an app version from before regions,
  // e.g. a stale cached bundle) would be missing from the region-scoped public
  // queries once the migration marker is set. Give it the region it is read
  // as anyway. Separate and best-effort: the rules let only Super-Admins add
  // a regionId, and approval must not depend on it.
  if (eventData && isMissingRegionId(eventData.regionId)) {
    try {
      await updateDoc(ref, { regionId: resolveRegionId(eventData) });
    } catch (err) {
      console.warn('Setting the default regionId during approval failed:', err);
    }
  }

  if (eventData?.category) {
    try {
      await ensureCategoryExists(eventData.category);
    } catch (err) {
      // Don't block approval on category seed failure — admin can
      // create it manually via the Kategorien tab.
      console.warn('ensureCategoryExists failed during approval:', err);
    }
  }
}

// Review queue: Super-Admin all pending events, a Regions-Moderator:in the
// pending events of her regions, everyone else their own.
export function usePendingEvents() {
  const { user, role, staffRegionIds } = useAuth();
  const [pendingEvents, setPendingEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const regionKey = Array.isArray(staffRegionIds) ? staffRegionIds.join(',') : '';
  // Imported events nobody has claimed are for Super-Admins unless switched on
  // (docs/event-import.md, "Visibility in Review").
  const { isSuperAdmin, moderatorsSeeInReview } = useReviewVisibility();

  useEffect(() => {
    setLoading(true);
    setPendingEvents([]);

    const access = getStaffAccess(role, regionKey ? regionKey.split(',') : []);
    const specs = staffEventQuerySpecs({
      access,
      uid: user?.uid,
      status: 'pending',
      includeOwn: false,
    });

    return subscribeEventQueries(
      specs,
      (eventData) => {
        const visible = filterCuratedForReview(eventData, { isSuperAdmin, moderatorsSeeInReview });
        const normalized = normalizeEvents(visible);
        normalized.sort(compareEventsByDateTime);
        setPendingEvents(normalized);
        setLoading(false);
        setError(null);
      },
      (err) => {
        console.error('usePendingEvents error:', err);
        setError(err.message);
        setLoading(false);
      }
    );
  }, [user, role, regionKey, isSuperAdmin, moderatorsSeeInReview]);

  const approveEvent = (eventId) => approveEventAsAdmin(eventId, user.uid);

  return { pendingEvents, loading, approveEvent };
}

/**
 * The query plan for the current region (see utils/regionQueries.js), or the
 * full query when `regionScoped` is off. `null` = wait (marker or, once the
 * marker is set, the region register not loaded yet; the region on `/` can
 * change when it arrives, and a resubscribe would read a region twice).
 */
export function useRegionEventQueryPlan({ regionScoped = false, allActive = false } = {}) {
  const {
    regionId,
    regions,
    combinedRegions,
    isNational,
    radiusFilter,
    loading: regionsLoading,
  } = useRegion();
  // Within a radius the events of every active region can qualify.
  const radiusMode = Boolean(radiusFilter) && !allActive;
  const radiusLat = radiusMode ? radiusFilter.lat : null;
  const radiusKm = radiusMode ? radiusFilter.km : null;
  const markerComplete = useRegionMigrationComplete({ enabled: regionScoped });
  // Combined view: the regions it covers; favourites (`allActive`): every active region.
  const activeKey = (isNational && !allActive ? combinedRegions : regions)
    .map((r) => r.id)
    .join(',');
  const waitForRegions = regionScoped && markerComplete === true && regionsLoading;
  const plan = useMemo(
    () =>
      waitForRegions
        ? null
        : buildPublicEventQueryPlan({
            markerComplete: regionScoped ? markerComplete : false,
            regionId,
            isNational: isNational || allActive || radiusMode,
            activeRegionIds: activeKey ? activeKey.split(',') : [],
            // Approved events of regions not open yet still show within the radius (y5rU56bn).
            radius: radiusMode ? { lat: radiusLat, km: radiusKm } : null,
          }),
    [
      waitForRegions,
      regionScoped,
      markerComplete,
      regionId,
      isNational,
      allActive,
      radiusMode,
      radiusLat,
      radiusKm,
      activeKey,
    ]
  );
  return plan;
}

/**
 * Approved events. Without options: every approved event (admin tabs).
 * `{ regionScoped: true }` (public lists): only the current region's events
 * plus online events, or with `allActive` / in the combined view those of the
 * active regions, once the regionId migration is marked complete; before that
 * the same full query as always. Callers keep filtering with useRegionEvents.
 */
export function useAllEvents({ regionScoped = false, allActive = false, enabled = true } = {}) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  // A failing region query (e.g. an index still building) falls back to the
  // full query for the rest of the page load instead of an empty calendar.
  const [scopedFailed, setScopedFailed] = useState(false);
  const plan = useRegionEventQueryPlan({ regionScoped: regionScoped && !scopedFailed, allActive });
  const planKey = queryPlanKey(plan);
  const lastModeRef = useRef(null);

  useEffect(() => {
    if (!enabled || planKey === 'pending') return undefined;
    const { mode, queries } = JSON.parse(planKey);
    // Switching from one region's queries to another's: don't show the old
    // region's list meanwhile. After the full query the old list is a
    // superset (the client filter still applies), so it may stay until the
    // new answer arrives.
    if (lastModeRef.current !== null && lastModeRef.current !== 'all') {
      setLoading(true);
      setEvents([]);
    }
    lastModeRef.current = mode;

    return subscribeEventQueries(
      queries,
      (eventData) => {
        const normalized = normalizeEvents(eventData);
        normalized.sort(compareEventsByDateTime);
        setEvents(normalized);
        setLoading(false);
        setError(null);
      },
      (err) => {
        if (mode !== 'all') {
          console.warn('Region query failed, loading all events instead:', err);
          setScopedFailed(true);
          return;
        }
        setError(err.message);
        setLoading(false);
      }
    );
  }, [planKey, enabled]);

  return { events, loading, error };
}

const EVENTS_VERSION_PATH = ['app_settings', 'eventsVersion'];
// The last version seen in the version doc, so the next visit can ask for the list at once
// instead of waiting for the Firestore connection first.
export const EVENTS_VERSION_STORAGE_KEY = 'tribe:eventsVersion';

function readCachedEventsVersion() {
  try {
    const v = Number(window.localStorage.getItem(EVENTS_VERSION_STORAGE_KEY));
    return Number.isSafeInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function storeEventsVersion(version) {
  try {
    if (version === null) window.localStorage.removeItem(EVENTS_VERSION_STORAGE_KEY);
    else window.localStorage.setItem(EVENTS_VERSION_STORAGE_KEY, String(version));
  } catch {
    // private mode / storage full: the next visit simply waits for the version doc
  }
}

// Approved events for the public pages. Instead of every visitor reading every
// event from Firestore, the list comes from /api/events.json, which the Hosting
// CDN caches per version. Only the tiny version doc is watched: when an event
// is approved or changed, a Cloud Function bumps it and the list is refetched.
// A returning visitor's list is requested right away with the version of the last
// visit (localStorage), in parallel to the Firestore connection; once the version doc
// answers with another version, that one is fetched and replaces it, so the list
// always ends on the current version. A failed request for the remembered version
// only waits for the version doc.
// If the version doc is missing or the fetch fails, it falls back to reading
// Firestore directly, as before. The local emulators have no such endpoint.
// `enabled: false` reads nothing (SimilarEvents uses the list only with two or
// more active regions, for `onlineRegionIds`).
export function usePublicEvents({ regionScoped = false, allActive = false, enabled = true } = {}) {
  const emulators = import.meta.env.VITE_USE_EMULATORS === 'true';
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [useFallback, setUseFallback] = useState(false);
  const [version, setVersion] = useState(null);
  const [cachedVersion, setCachedVersion] = useState(() =>
    emulators || !enabled ? null : readCachedEventsVersion()
  );
  // The version from the version doc (null until it answered), for the fetch below.
  const liveVersionRef = useRef(null);
  const loadedVersionRef = useRef(null);

  useEffect(() => {
    if (emulators || !enabled) return undefined;
    return onSnapshot(
      doc(db, ...EVENTS_VERSION_PATH),
      (snap) => {
        const v = snap.exists() ? snap.data().version : null;
        if (typeof v === 'number') {
          liveVersionRef.current = v;
          storeEventsVersion(v);
          setVersion(v);
        } else {
          storeEventsVersion(null);
          setUseFallback(true);
        }
      },
      () => setUseFallback(true)
    );
  }, [emulators, enabled]);

  const wanted = version ?? cachedVersion;

  useEffect(() => {
    if (wanted === null || loadedVersionRef.current === wanted) return undefined;
    const controller = new AbortController();
    // Only reports a slow / failed download to the connection hint; it never aborts
    // the request and does not change the fallback below.
    const slowWatch = watchSlowLoad('events');
    fetch(`/api/events.json?v=${wanted}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          // The server answered: not a connection problem.
          slowWatch.done();
          throw new Error(`events.json ${res.status}`);
        }
        return res.json();
      })
      .then((data) => {
        slowWatch.done();
        const normalized = normalizeEvents(data);
        normalized.sort(compareEventsByDateTime);
        loadedVersionRef.current = wanted;
        setEvents(normalized);
        setLoading(false);
        setError(null);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        slowWatch.failed();
        // Only the guess from the last visit failed: forget it and wait for the version doc.
        if (liveVersionRef.current !== wanted) setCachedVersion(null);
        else setUseFallback(true);
      });
    return () => {
      slowWatch.cancel();
      controller.abort();
    };
  }, [wanted]);

  const direct = useAllEvents({
    regionScoped,
    allActive,
    enabled: enabled && (emulators || useFallback),
  });
  return emulators || useFallback ? direct : { events, loading, error };
}

export function useEventById(eventId) {
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!eventId) {
      setLoading(false);
      return;
    }

    const docRef = doc(db, 'events', eventId);
    const unsubscribe = onSnapshot(
      docRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const isOnline = Boolean(data.isOnline);
          const normalized = {
            id: docSnap.id,
            ...data,
            category: normalizeCategory(data),
            bezirk: isOnline ? '' : data.bezirk || '',
            isOnline,
            regionId: resolveRegionId(data),
            status: data.status || 'pending',
            organizer: data.organizer || { name: '', email: '' },
            kontakt: data.kontakt || '',
            registration: data.registration || '',
            priceCurrency: normalizeCurrency(data.priceCurrency),
          };
          setEvent(normalized);
        } else {
          setEvent(null);
        }
        setLoading(false);
        setError(null);
      },
      (err) => {
        console.error('useEventById error:', err);
        setError(err.message);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [eventId]);

  return { event, loading, error };
}
