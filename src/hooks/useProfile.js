import { useState, useEffect } from 'react';
import {
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
  serverTimestamp,
  deleteField,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  DISPLAY_NAME_MAX,
  normalizeFireplace,
  publicFireplaceLabel,
  splitProfileData,
} from '../utils/profile';
import { foldName } from '../utils/mentions';
import { normalizeFocalPoint } from '../lib/eventImage';
import { normalizePhotoZoom } from '../components/AvatarImage';
import { findUniqueProfileSlug, slugifyName } from '../lib/slug';
import { normalizeUsername } from '../utils/username';
import { DEFAULT_REGION_ID, resolveDirectoryRegionIds } from '../utils/regions';
import { normalizeSelection } from '../utils/placeSelection';

export const NOTIFICATION_PREFERENCE_KEYS = [
  'notifyOnSubmitted',
  'notifyOnChangesRequested',
  'notifyOnPublished',
  'notifyOnDeleted',
  'notifyOnContactMessage',
  'notifyOnFavoriteCancelled',
  'notifyOnDirectMessage',
  'notifyOnEventChat',
  'notifyNewsletter',
  'pushOnEventStatus',
  'pushOnDirectMessage',
  'pushOnMention',
  'pushOnEventChat',
  'pushStaffReview',
];

const DEFAULT_NOTIFICATION_PREFERENCES = {
  notifyOnSubmitted: true,
  notifyOnChangesRequested: true,
  notifyOnPublished: true,
  notifyOnDeleted: true,
  notifyOnContactMessage: true,
  notifyOnFavoriteCancelled: true,
  notifyOnDirectMessage: true,
  notifyOnEventChat: true,
  notifyNewsletter: false,
  // Push (docs/push-notifications.md): only reaches devices where push is on, so the
  // member topics default to on; the team topic stays opt-in. pushOnEventStatus also
  // covers the team's question (the former pushOnReviewMessage is not read any more).
  pushOnEventStatus: true,
  pushOnDirectMessage: true,
  pushOnMention: true,
  pushOnEventChat: true,
  pushStaffReview: false,
};

const EMPTY_PROFILE = {
  displayName: '',
  bio: '',
  bioHtml: '',
  website: '',
  contact: '',
  photoURL: null,
  photoFocalPoint: null,
  photoZoom: 1,
  slug: '',
  username: '',
  socialMedia: { facebook: '', instagram: '', sharePublicly: false },
  listedInDirectory: false,
  directoryCategories: [],
  directoryRegions: [],
  directoryRegionIds: [DEFAULT_REGION_ID],
  showOnlineStatus: false,
  allowMentions: true,
  fireplace: null,
  fireplaceVisible: false,
  instagramConsentDefault: false,
  onboardingDismissed: false,
  placeSelection: null,
  eventFormDefaults: null,
  savedVenues: [],
  onboardingCompleted: null,
  createdAt: null,
  updatedAt: null,
};

function normalizePreferences(data) {
  const prefs = { ...DEFAULT_NOTIFICATION_PREFERENCES };
  for (const key of NOTIFICATION_PREFERENCE_KEYS) {
    if (typeof data[key] === 'boolean') {
      prefs[key] = data[key];
    }
  }
  return prefs;
}

function stringArray(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

function normalizeSocialMedia(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    facebook: typeof obj.facebook === 'string' ? obj.facebook : '',
    instagram: typeof obj.instagram === 'string' ? obj.instagram : '',
    sharePublicly: obj.sharePublicly === true,
  };
}

function normalize(data) {
  if (!data) return EMPTY_PROFILE;
  return {
    displayName: data.displayName || '',
    bio: data.bio || '',
    bioHtml: data.bioHtml || '',
    website: data.website || '',
    contact: data.contact || '',
    photoURL: data.photoURL || null,
    photoFocalPoint: normalizeFocalPoint(data.photoFocalPoint),
    photoZoom: normalizePhotoZoom(data.photoZoom),
    slug: data.slug || '',
    username: normalizeUsername(data.username || ''),
    socialMedia: normalizeSocialMedia(data.socialMedia),
    listedInDirectory: data.listedInDirectory === true,
    directoryCategories: stringArray(data.directoryCategories),
    directoryRegions: stringArray(data.directoryRegions),
    directoryRegionIds: resolveDirectoryRegionIds(data),
    showOnlineStatus: data.showOnlineStatus === true,
    // On by default: only an explicit false (the person switched it off) counts as off.
    allowMentions: data.allowMentions !== false,
    // Feuerplatz: private place, public only as a name while fireplaceVisible is on.
    fireplace: normalizeFireplace(data.fireplace),
    fireplaceVisible: data.fireplaceVisible === true,
    instagramConsentDefault: data.instagramConsentDefault === true,
    onboardingDismissed: data.onboardingDismissed === true,
    // "Wo bist du?" place + radius mirrored by PlaceSelectionSync (null without one).
    placeSelection: normalizeSelection(data.placeSelection),
    // Remembered answers of the create-event wizard (src/utils/eventFormDefaults.js).
    eventFormDefaults:
      data.eventFormDefaults && typeof data.eventFormDefaults === 'object'
        ? data.eventFormDefaults
        : null,
    savedVenues: Array.isArray(data.savedVenues) ? data.savedVenues : [],
    // true = finished, false = new account that has not finished it yet,
    // null = older account from before the wizard (see shouldOfferOnboarding).
    onboardingCompleted:
      typeof data.onboardingCompleted === 'boolean' ? data.onboardingCompleted : null,
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
  };
}

export function useProfile(uid) {
  const [profile, setProfile] = useState(null);
  const [notificationPreferences, setNotificationPreferences] = useState(
    DEFAULT_NOTIFICATION_PREFERENCES
  );
  const [loading, setLoading] = useState(true);
  const [exists, setExists] = useState(false);

  useEffect(() => {
    setProfile(null);
    setNotificationPreferences(DEFAULT_NOTIFICATION_PREFERENCES);
    setLoading(true);
    setExists(false);

    if (!uid) {
      setLoading(false);
      return undefined;
    }

    const profileRef = doc(db, 'users', uid);
    const unsubscribe = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(normalize(snap.data()));
          setNotificationPreferences(normalizePreferences(snap.data()));
          setExists(true);
        } else {
          setProfile(EMPTY_PROFILE);
          setNotificationPreferences(DEFAULT_NOTIFICATION_PREFERENCES);
          setExists(false);
        }
        setLoading(false);
      },
      (err) => {
        console.error('useProfile error:', err);
        setProfile(EMPTY_PROFILE);
        setNotificationPreferences(DEFAULT_NOTIFICATION_PREFERENCES);
        setExists(false);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [uid]);

  const save = async (updates) => {
    if (!uid) throw new Error('Cannot save profile without a uid');
    const profileRef = doc(db, 'users', uid);
    const publicProfileRef = doc(db, 'users', uid, 'publicProfile', 'data');
    const updatedAt = serverTimestamp();

    const currentSlug = profile?.slug || '';
    const currentUsername = normalizeUsername(profile?.username || '');
    const hasUsernameUpdate = Object.prototype.hasOwnProperty.call(updates, 'username');
    const incomingUsername = hasUsernameUpdate
      ? normalizeUsername(updates.username || '')
      : currentUsername;
    const effectiveDisplayName =
      updates.displayName !== undefined ? updates.displayName : profile?.displayName || '';

    let nextSlug = currentSlug;
    if (incomingUsername) {
      // Username is the source of truth for the public path. Re-derive when
      // it changed or when we still need a first slug for this user.
      if (incomingUsername !== currentUsername || !currentSlug) {
        nextSlug = await findUniqueProfileSlug(incomingUsername, uid);
      }
    } else if (!currentSlug && effectiveDisplayName) {
      // First save for a brand-new user without a username: fall back to
      // the displayName so the public URL is non-empty by default.
      nextSlug = await findUniqueProfileSlug(effectiveDisplayName, uid);
    } else if (updates.displayName !== undefined && !currentUsername && !incomingUsername) {
      // Legacy behaviour for users who never set a username: keep the slug
      // in sync with displayName changes so the public URL stays stable.
      const desiredSlug = slugifyName(effectiveDisplayName);
      if (slugifyName(profile?.displayName) !== desiredSlug) {
        nextSlug = await findUniqueProfileSlug(effectiveDisplayName, uid);
      }
    }

    const payload = {
      ...updates,
      username: incomingUsername,
      slug: nextSlug,
      updatedAt,
    };
    if (!exists) {
      payload.createdAt = serverTimestamp();
    }

    // Split the original updates (not the full payload) so callers that only
    // touch private fields don't accidentally write to the public doc.
    // Normalise username here so the public mirror receives the canonical
    // form regardless of the casing/whitespace in `updates`.
    const normalisedUpdates =
      'username' in updates ? { ...updates, username: incomingUsername } : updates;
    const { publicDoc } = splitProfileData(normalisedUpdates);

    // socialMedia is mirrored to the publicProfile doc only when the user has
    // opted in via sharePublicly. Toggling it off after a previous on must
    // actively remove the field so it does not linger for public readers.
    if ('socialMedia' in publicDoc) {
      const wasPubliclyShared = profile?.socialMedia?.sharePublicly === true;
      const willBePubliclyShared =
        updates.socialMedia?.sharePublicly !== undefined
          ? updates.socialMedia.sharePublicly === true
          : wasPubliclyShared;

      if (willBePubliclyShared) {
        const sm =
          publicDoc.socialMedia && typeof publicDoc.socialMedia === 'object'
            ? publicDoc.socialMedia
            : {};
        publicDoc.socialMedia = {
          facebook: typeof sm.facebook === 'string' ? sm.facebook.trim() : '',
          instagram: typeof sm.instagram === 'string' ? sm.instagram.trim() : '',
          sharePublicly: true,
        };
      } else if (wasPubliclyShared) {
        publicDoc.socialMedia = deleteField();
      } else {
        delete publicDoc.socialMedia;
      }
    }

    // @mention search runs on `mentionName` (folded display name) of the public
    // profile. It exists only while the person allows being mentioned.
    if ('allowMentions' in updates || updates.displayName !== undefined) {
      const allowsMentions =
        updates.allowMentions !== undefined
          ? updates.allowMentions === true
          : profile?.allowMentions === true;
      if (allowsMentions) {
        publicDoc.mentionName = foldName(effectiveDisplayName).slice(0, DISPLAY_NAME_MAX);
      } else if (profile?.allowMentions === true) {
        publicDoc.mentionName = deleteField();
      }
    }

    // The Feuerplatz reaches the public doc as a bare place name, and only while the switch
    // is on. Switching off / removing it deletes the name there again.
    if ('fireplace' in updates || 'fireplaceVisible' in updates) {
      const label = publicFireplaceLabel(profile, updates);
      if (label) {
        publicDoc.fireplaceLabel = label;
      } else if (publicFireplaceLabel(profile, {})) {
        publicDoc.fireplaceLabel = deleteField();
      }
    }

    const batch = writeBatch(db);
    batch.set(profileRef, payload, { merge: true });
    if (Object.keys(publicDoc).length > 0 || nextSlug !== currentSlug) {
      const publicPayload = {
        ...publicDoc,
        slug: nextSlug,
        updatedAt,
      };
      batch.set(publicProfileRef, publicPayload, { merge: true });
    }
    await batch.commit();
    return nextSlug;
  };

  return {
    profile,
    notificationPreferences,
    loading,
    exists,
    save,
  };
}
