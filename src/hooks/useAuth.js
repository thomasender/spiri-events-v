import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  onIdTokenChanged,
  updateProfile,
  updateEmail,
  verifyBeforeUpdateEmail,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  EmailAuthProvider,
  getIdTokenResult,
  getAdditionalUserInfo,
} from 'firebase/auth';
import {
  FieldPath,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  serverTimestamp,
  deleteDoc,
  deleteField,
  updateDoc,
  writeBatch,
  query,
  where,
} from 'firebase/firestore';
import { REACTION_EMOJIS } from '../utils/reactions';
import { chatRoomIdsToClean } from '../utils/chat';
import { knownActiveRegionIds } from './useRegions';
import { splitProfileData } from '../utils/profile';
import { termsAcceptanceFields } from '../utils/terms';
import { revokeCalendarFeedToken } from './useCalendarFeedToken';
import { findUniqueProfileSlug } from '../lib/slug';
import { auth, db, callable, getStorageInstance } from '../lib/firebase';
import { readPendingRegistration } from '../lib/eventRegistration';
import { disablePushOnDevice } from '../lib/pushMessaging';
import { hasGuestWizardDraft } from '../utils/wizardDraftStorage';
import { hasPendingClaimToken } from '../utils/eventClaim';
import {
  checkRateLimit,
  recordRateLimitAttempt,
  formatRetryAfter,
  rateLimitBucket,
  RATE_LIMIT_PRESETS,
} from '../utils/rateLimit';

const ADMIN_EMULATOR_USERS = ['admin@test.com', 'mathis.aut@gmail.com'];
const GOOGLE_PROVIDER_ID = 'google.com';
const EMPTY_REGION_IDS = [];
export const MIN_PASSWORD_LENGTH = 8;

const AUTH_ERROR_MESSAGES = {
  'auth/invalid-credential': 'E-Mail oder Passwort sind falsch.',
  'auth/wrong-password': 'Das Passwort ist falsch.',
  'auth/invalid-login-credentials': 'E-Mail oder Passwort sind falsch.',
  'auth/user-mismatch': 'Die Anmeldung passt nicht zum aktuellen Konto.',
  'auth/user-not-found': 'Kein Konto mit dieser E-Mail-Adresse gefunden.',
  'auth/requires-recent-login': 'Bitte melde dich erneut an, bevor du diese Aktion ausführst.',
  'auth/email-already-in-use': 'Diese E-Mail-Adresse wird bereits verwendet.',
  'auth/invalid-email': 'Bitte gib eine gültige E-Mail-Adresse ein.',
  'auth/weak-password': 'Das Passwort ist zu schwach.',
  'auth/too-many-requests': 'Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.',
  'auth/network-request-failed': 'Netzwerkfehler. Bitte überprüfe deine Internetverbindung.',
  'auth/user-disabled': 'Dieses Konto wurde deaktiviert.',
  'auth/user-token-expired': 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.',
  'auth/user-token-revoked': 'Deine Sitzung wurde ungültig gemacht. Bitte melde dich erneut an.',
  'auth/popup-closed-by-user': 'Anmeldung abgebrochen.',
  'auth/popup-blocked':
    'Das Anmeldefenster wurde vom Browser blockiert. Bitte erlaube Pop-ups für diese Seite.',
  'auth/cancelled-popup-request': 'Anmeldung abgebrochen.',
  'auth/account-exists-with-different-credential':
    'Für diese E-Mail-Adresse ist bereits eine andere Anmeldemethode registriert.',
  'auth/unauthorized-domain':
    'Diese Domain ist für die Google-Anmeldung nicht freigegeben. Bitte informiere den Seitenbetreiber.',
  'auth/operation-not-allowed':
    'Die Google-Anmeldung ist derzeit nicht verfügbar. Bitte versuche es später erneut.',
  'auth/internal-error':
    'Ein interner Fehler ist aufgetreten. Bitte versuche es in einem Moment erneut.',
  'auth/app-not-authorized':
    'Diese App ist nicht für die Google-Anmeldung autorisiert. Bitte informiere den Seitenbetreiber.',
  'auth/invalid-api-key':
    'Es liegt ein Konfigurationsproblem vor. Bitte informiere den Seitenbetreiber.',
  'auth/invalid-oauth-client-id':
    'Es liegt ein Konfigurationsproblem vor. Bitte informiere den Seitenbetreiber.',
  'auth/invalid-tenant-id':
    'Es liegt ein Konfigurationsproblem vor. Bitte informiere den Seitenbetreiber.',
  'auth/email-change-failed':
    'Die E-Mail-Adresse konnte nicht geändert werden. Bitte versuche es mit einer anderen E-Mail-Adresse.',
};

export function authErrorMessage(err) {
  if (!err) return 'Ein Fehler ist aufgetreten.';
  return AUTH_ERROR_MESSAGES[err.code] || 'Ein Fehler ist aufgetreten. Bitte versuche es erneut.';
}

const VERIFICATION_EMAIL_ERROR_MESSAGES = {
  'functions/resource-exhausted':
    'Die Bestätigungs-E-Mail kann im Moment nicht verschickt werden, weil gerade zu viele E-Mails angefordert wurden. Bitte versuche es in ein paar Stunden erneut.',
  'functions/unavailable':
    'Die Bestätigungs-E-Mail konnte gerade nicht verschickt werden. Bitte versuche es später erneut.',
  'functions/internal':
    'Die Bestätigungs-E-Mail konnte gerade nicht verschickt werden. Bitte versuche es später erneut.',
  'functions/deadline-exceeded':
    'Die Bestätigungs-E-Mail konnte gerade nicht verschickt werden. Bitte versuche es später erneut.',
};

/**
 * German message for a failed (re)send of the verification email. The
 * callable reports quota / provider problems as `functions/*` codes, which
 * authErrorMessage() does not know and would turn into the generic
 * "Ein Fehler ist aufgetreten".
 */
export function verificationEmailErrorMessage(err) {
  const code = err?.code;
  if (code && VERIFICATION_EMAIL_ERROR_MESSAGES[code]) {
    return VERIFICATION_EMAIL_ERROR_MESSAGES[code];
  }
  return authErrorMessage(err);
}

// Own staff doc `admin_users/{uid}` (users may read their own): `role` and,
// for a Regions-Moderator:in, her `regionIds`.
async function checkFirestoreAdminRole(user) {
  const none = { role: null, regionIds: [] };
  if (!user?.email) return none;
  try {
    const adminDocRef = doc(db, 'admin_users', user.uid);
    const adminDoc = await getDoc(adminDocRef);
    if (adminDoc.exists()) {
      const data = adminDoc.data();
      return {
        role: data.role || 'Admin',
        regionIds: Array.isArray(data.regionIds) ? data.regionIds : [],
      };
    }
    if (ADMIN_EMULATOR_USERS.includes(user.email)) {
      return { role: 'Admin', regionIds: [] };
    }
  } catch (err) {
    console.warn('Error checking Firestore admin role:', err);
  }
  return none;
}

async function seedProfileDoc(
  user,
  displayName,
  photoURL,
  {
    notifyNewsletter = false,
    isNewAccount = false,
    recordSiteOrigin = isNewAccount,
    acceptedTerms = false,
  } = {}
) {
  try {
    const profileRef = doc(db, 'users', user.uid);
    const publicProfileRef = doc(db, 'users', user.uid, 'publicProfile', 'data');
    const fallbackName =
      displayName || user.displayName || (user.email ? user.email.split('@')[0] : '');
    const fallbackPhoto = photoURL || user.photoURL || null;
    const slug = await findUniqueProfileSlug(fallbackName, user.uid);
    const now = serverTimestamp();
    const privatePayload = {
      displayName: fallbackName,
      bio: '',
      website: '',
      contact: user.email || '',
      photoURL: fallbackPhoto,
      slug,
      notifyNewsletter: Boolean(notifyNewsletter),
      // Only on registration (Google sign-in seeds on every login): marks the
      // account as one that gets the onboarding wizard until it is finished.
      ...(isNewAccount ? { onboardingCompleted: false } : {}),
      // Domain the account was created on (thetribe.at, deintribe.de, ...): the
      // links in all mails to this user point to it. Never changed afterwards.
      ...(recordSiteOrigin ? { siteOrigin: window.location.origin } : {}),
      // Consent to the Nutzungsbedingungen, only when the account is created
      // (checkbox / Google hint). Existing accounts are not asked again.
      ...(acceptedTerms ? termsAcceptanceFields(now) : {}),
      createdAt: now,
      updatedAt: now,
    };
    const { publicDoc } = splitProfileData(privatePayload);
    const publicPayload = { ...publicDoc, updatedAt: now };
    const batch = writeBatch(db);
    batch.set(profileRef, privatePayload, { merge: true });
    batch.set(publicProfileRef, publicPayload, { merge: true });
    await batch.commit();
  } catch (err) {
    console.warn('Failed to seed profile doc:', err);
  }
}

export function isGoogleProviderUser(user) {
  if (!user?.providerData) return false;
  return user.providerData.some((p) => p?.providerId === GOOGLE_PROVIDER_ID);
}

export function isPasswordProviderUser(user) {
  if (!user?.providerData || user.providerData.length === 0) {
    return Boolean(user?.email);
  }
  return user.providerData.some((p) => p?.providerId === 'password');
}

// Removes the "who sits at the fire" and online-dot heartbeats before logging
// out: once signed out the rules refuse the delete, and the person would stay
// listed until the heartbeat goes stale. Every Lagerfeuer (`lagerfeuer` plus the
// rooms of the active regions). Capped so an offline logout (writes wait for the
// server) never hangs.
export async function dropHeartbeats(uid, waitMs = 2000, activeRegionIds = knownActiveRegionIds()) {
  if (!uid) return;
  const deletes = Promise.allSettled([
    ...chatRoomIdsToClean(activeRegionIds).map((room) =>
      deleteDoc(doc(db, 'chat_rooms', room, 'presence', uid))
    ),
    deleteDoc(doc(db, 'presence', uid)),
  ]);
  let timer;
  const cap = new Promise((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });
  await Promise.race([deletes, cap]);
  clearTimeout(timer);
}

// useAuth() is not a shared provider: ~70 components each mount their own
// onAuthStateChanged listener. Each one used to force its own token refresh
// (securetoken.googleapis.com), so one page load fired dozens of refreshes and
// Google answered with auth/quota-exceeded, which also broke approving events.
// All instances now share one forced refresh + role lookup per user.
const STAFF_ROLE_TTL_MS = 30_000;
let staffRoleCache = null;

function resolveStaffRole(firebaseUser) {
  const now = Date.now();
  if (
    staffRoleCache &&
    staffRoleCache.uid === firebaseUser.uid &&
    now - staffRoleCache.at < STAFF_ROLE_TTL_MS
  ) {
    return staffRoleCache.promise;
  }
  const promise = (async () => {
    try {
      const tokenResult = await getIdTokenResult(firebaseUser, true);
      const tokenRole = tokenResult.claims.role ?? null;
      if (tokenRole) return { role: tokenRole, regionIds: EMPTY_REGION_IDS };
      return await checkFirestoreAdminRole(firebaseUser);
    } catch (err) {
      console.warn('Error getting ID token result:', err);
      return checkFirestoreAdminRole(firebaseUser);
    }
  })();
  staffRoleCache = { uid: firebaseUser.uid, at: now, promise };
  return promise;
}

export function useAuth() {
  const [user, setUser] = useState(() => auth.currentUser);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState(null);
  // Regions of a Regions-Moderator:in (role 'RegionModerator'); [] otherwise.
  const [staffRegionIds, setStaffRegionIds] = useState(EMPTY_REGION_IDS);
  const [emailVerified, setEmailVerified] = useState(() =>
    Boolean(auth.currentUser?.emailVerified)
  );

  const refreshEmailVerified = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    try {
      await current.reload();
      if (current.emailVerified) {
        // Firestore rules read `email_verified` from the ID token, which is
        // cached for up to an hour. Without a forced refresh the UI unlocks
        // event creation while the create itself is still rejected.
        await current.getIdToken(true);
      }
      setEmailVerified(Boolean(current.emailVerified));
    } catch (err) {
      console.warn('Error reloading user to refresh emailVerified:', err);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setEmailVerified(Boolean(firebaseUser?.emailVerified));
      if (firebaseUser) {
        const staff = await resolveStaffRole(firebaseUser);
        setRole(staff.role);
        setStaffRegionIds(staff.regionIds);
      } else {
        staffRoleCache = null;
        setRole(null);
        setStaffRegionIds(EMPTY_REGION_IDS);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  // Confirming the e-mail ("Ich habe bestätigt – erneut prüfen", the link in
  // another tab) reloads the same user object: onAuthStateChanged stays
  // silent, but the token listener fires. Every useAuth instance (the
  // "Event erstellen" page, header, FAB) has to see it, not only the one
  // that triggered the reload, or the page stays locked.
  useEffect(
    () =>
      onIdTokenChanged(auth, (firebaseUser) => {
        setEmailVerified(Boolean(firebaseUser?.emailVerified));
      }),
    []
  );

  const canCreateEvents = useMemo(
    () => Boolean(user) && (role === 'Admin' || emailVerified),
    [user, role, emailVerified]
  );

  const register = async (email, password, displayName, subscribeNewsletter = false) => {
    const bucket = rateLimitBucket('register', email);
    const preset = RATE_LIMIT_PRESETS.register;
    const status = checkRateLimit({ bucket, ...preset });
    if (!status.allowed) {
      const err = new Error(formatRetryAfter(status.retryAfterMs));
      err.code = 'auth/too-many-requests';
      err.retryAfterMs = status.retryAfterMs;
      throw err;
    }
    recordRateLimitAttempt({ bucket, ...preset });
    // Read before the account exists: once signed in, the favorites store consumes it.
    const pendingEventId = readPendingRegistration()?.eventId ?? null;
    // A guest filled in "Event erstellen" first: the confirmation link leads back
    // to the wizard's last page (docs/guest-event-draft.md).
    // An organizer came from the claim link (/uebernehmen): back there instead
    // (docs/event-import.md, "Claim"); the token itself stays in the browser.
    const afterVerify = hasGuestWizardDraft()
      ? 'createEvent'
      : hasPendingClaimToken()
        ? 'claimEvents'
        : null;
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName) {
      await updateProfile(credential.user, { displayName });
    }
    await seedProfileDoc(credential.user, displayName, null, {
      notifyNewsletter: Boolean(subscribeNewsletter),
      isNewAccount: true,
      // AuthForm only calls register() with the terms checkbox ticked.
      acceptedTerms: true,
    });
    try {
      await requestVerificationEmail(credential.user, pendingEventId, afterVerify);
    } catch (err) {
      console.warn('Failed to send initial verification email:', err);
    }
    setEmailVerified(Boolean(credential.user?.emailVerified));
    return credential;
  };

  // `pendingEventId`: a guest registered for this event before creating the
  // account ("Zum Event anmelden"); the mail then names the event.
  // `afterVerify`: 'createEvent' makes the link lead back to the event wizard.
  const requestVerificationEmail = async (
    targetUser = auth.currentUser,
    pendingEventId = null,
    afterVerify = null
  ) => {
    if (!targetUser) {
      throw { code: 'auth/no-current-user', message: 'Kein angemeldeter Benutzer.' };
    }
    const fn = callable('sendVerificationEmail');
    await fn({
      userId: targetUser.uid,
      ...(pendingEventId && { pendingEventId }),
      ...(afterVerify && { afterVerify }),
    });
  };

  const resendVerificationEmail = async ({ afterVerify = null } = {}) => {
    await requestVerificationEmail(auth.currentUser, null, afterVerify);
  };

  const login = async (email, password) => {
    const bucket = rateLimitBucket('login', email);
    const preset = RATE_LIMIT_PRESETS.login;
    const status = checkRateLimit({ bucket, ...preset });
    if (!status.allowed) {
      const err = new Error(formatRetryAfter(status.retryAfterMs));
      err.code = 'auth/too-many-requests';
      err.retryAfterMs = status.retryAfterMs;
      throw err;
    }
    recordRateLimitAttempt({ bucket, ...preset });
    return signInWithEmailAndPassword(auth, email, password);
  };

  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(auth, provider);
    // A new Google account agrees through the hint under the Google button.
    const isNewUser = getAdditionalUserInfo(credential)?.isNewUser === true;
    await seedProfileDoc(credential.user, credential.user.displayName, credential.user.photoURL, {
      recordSiteOrigin: isNewUser,
      acceptedTerms: isNewUser,
    });
    return credential;
  };

  const logout = async () => {
    const uid = auth.currentUser?.uid;
    // Push: this device stops getting the account's notifications (shared devices).
    await Promise.all([dropHeartbeats(uid), uid ? disablePushOnDevice(uid) : null]);
    return signOut(auth);
  };

  const resetPassword = async (email) => {
    const bucket = rateLimitBucket('passwordReset', email);
    const preset = RATE_LIMIT_PRESETS.passwordReset;
    const status = checkRateLimit({ bucket, ...preset });
    if (!status.allowed) {
      const err = new Error(formatRetryAfter(status.retryAfterMs));
      err.code = 'auth/too-many-requests';
      err.retryAfterMs = status.retryAfterMs;
      throw err;
    }
    recordRateLimitAttempt({ bucket, ...preset });
    try {
      const fn = callable('sendPasswordResetEmailFn');
      await fn({ email });
    } catch (err) {
      const code = err?.code || err?.details?.code;
      if (code === 'functions/resource-exhausted') {
        const retryAfterMs = err?.details?.retryAfterMs;
        const wrapped = new Error(formatRetryAfter(retryAfterMs || 60_000));
        wrapped.code = 'auth/too-many-requests';
        wrapped.retryAfterMs = retryAfterMs;
        throw wrapped;
      }
      throw err;
    }
  };

  const reauthenticate = async (password) => {
    const current = auth.currentUser;
    if (!current?.email) {
      throw { code: 'auth/no-current-user', message: 'Kein angemeldeter Benutzer.' };
    }
    const credential = EmailAuthProvider.credential(current.email, password);
    return reauthenticateWithCredential(current, credential);
  };

  const reauthenticateWithGoogle = async () => {
    const current = auth.currentUser;
    if (!current) {
      throw { code: 'auth/no-current-user', message: 'Kein angemeldeter Benutzer.' };
    }
    return reauthenticateWithPopup(current, new GoogleAuthProvider());
  };

  const reauthenticateCurrent = async (password) => {
    if (password) {
      await reauthenticate(password);
      return;
    }
    if (isGoogleProviderUser(auth.currentUser)) {
      await reauthenticateWithGoogle();
      return;
    }
    throw {
      code: 'auth/missing-password',
      message: 'Bitte gib dein Passwort ein, um fortzufahren.',
    };
  };

  const changeEmail = async (newEmail, password) => {
    await reauthenticateCurrent(password);
    const current = auth.currentUser;
    if (!current?.email) {
      throw { code: 'auth/no-current-user', message: 'Kein angemeldeter Benutzer.' };
    }

    let availabilityChecked = false;
    try {
      const fn = callable('checkEmailAvailability');
      const result = await fn({ email: newEmail, currentEmail: current.email });
      availabilityChecked = true;
      if (result?.data?.available === false) {
        throw { code: 'auth/email-change-failed', message: 'Email already in use.' };
      }
    } catch (err) {
      const code = err?.code || err?.details?.code;
      if (code === 'auth/email-change-failed') throw err;
      if (code === 'functions/resource-exhausted') {
        const retryAfterMs = err?.details?.retryAfterMs;
        const wrapped = new Error(formatRetryAfter(retryAfterMs || 60_000));
        wrapped.code = 'auth/too-many-requests';
        wrapped.retryAfterMs = retryAfterMs;
        throw wrapped;
      }
      if (
        code === 'functions/not-found' ||
        code === 'functions/unavailable' ||
        code === 'functions/internal'
      ) {
        console.warn(
          'checkEmailAvailability unavailable; falling back to verifyBeforeUpdateEmail',
          code
        );
      } else {
        throw err;
      }
    }

    try {
      await verifyBeforeUpdateEmail(current, newEmail);
    } catch (err) {
      if (err?.code === 'auth/email-already-in-use') {
        throw { code: 'auth/email-change-failed', message: err.message };
      }
      throw err;
    }
    if (!availabilityChecked) {
      console.warn(
        'changeEmail completed without server-side availability check; verifyBeforeUpdateEmail is the only guard'
      );
    }
    return current;
  };

  const deleteAccount = async (password) => {
    const current = auth.currentUser;
    if (!current?.uid) {
      throw { code: 'auth/no-current-user', message: 'Kein angemeldeter Benutzer.' };
    }
    const uid = current.uid;

    await reauthenticateCurrent(password);

    try {
      const [{ ref: storageRef, listAll, deleteObject }, storage] = await Promise.all([
        import('firebase/storage'),
        getStorageInstance(),
      ]);
      const userFolder = storageRef(storage, `users/${uid}`);
      const listed = await listAll(userFolder);
      await Promise.all(listed.items.map((item) => deleteObject(item).catch(() => {})));
    } catch (err) {
      if (err?.code !== 'storage/object-not-found') {
        console.warn('Failed to delete profile storage:', err);
      }
    }

    try {
      // Server-only collection: the callable deletes calendarFeedTokens/{uid}.
      // calendarFeed also refuses tokens of deleted accounts if this fails.
      await revokeCalendarFeedToken();
    } catch (err) {
      console.warn('Failed to delete calendar feed token:', err);
    }

    // Own emoji reactions on other people's messages (chat, private, Kerzenraum).
    const myReaction = new FieldPath('reactions', uid);
    const dropMyReactions = async (messagesRef) => {
      const reacted = await getDocs(query(messagesRef, where(myReaction, 'in', REACTION_EMOJIS)));
      await Promise.all(reacted.docs.map((m) => updateDoc(m.ref, myReaction, deleteField())));
    };

    try {
      // Own chat messages and the cooldown marker in every Lagerfeuer (`lagerfeuer` plus the
      // rooms of the active regions; the messages would also be purged after 10 days, but a
      // deleted account should not linger).
      let activeIds = knownActiveRegionIds();
      try {
        const active = await getDocs(query(collection(db, 'regions'), where('active', '==', true)));
        activeIds = [...new Set([...activeIds, ...active.docs.map((d) => d.id)])];
      } catch (err) {
        console.warn('Failed to load active regions for chat cleanup:', err);
      }
      for (const room of chatRoomIdsToClean(activeIds)) {
        try {
          const messages = collection(db, 'chat_rooms', room, 'messages');
          const chatMessages = await getDocs(query(messages, where('authorUid', '==', uid)));
          await Promise.all(chatMessages.docs.map((m) => deleteDoc(m.ref)));
          await dropMyReactions(messages).catch((err) =>
            console.warn('Failed to delete chat reactions:', err)
          );
          await deleteDoc(doc(db, 'chat_rooms', room, 'members', uid));
        } catch (err) {
          console.warn(`Failed to delete chat data in ${room}:`, err);
        }
      }
      // Private messages: own messages in every conversation, blocks, settings.
      const threads = await getDocs(
        query(collection(db, 'dm_threads'), where('participants', 'array-contains', uid))
      );
      for (const thread of threads.docs) {
        const own = await getDocs(
          query(collection(thread.ref, 'messages'), where('authorUid', '==', uid))
        );
        await Promise.all(own.docs.map((m) => deleteDoc(m.ref)));
        await dropMyReactions(collection(thread.ref, 'messages')).catch((err) =>
          console.warn('Failed to delete message reactions:', err)
        );
      }
      const blocks = await getDocs(query(collection(db, 'dm_blocks'), where('blocker', '==', uid)));
      await Promise.all(blocks.docs.map((b) => deleteDoc(b.ref)));
      await deleteDoc(doc(db, 'dm_settings', uid));
      await deleteDoc(doc(db, 'dm_starters', uid));
      await deleteDoc(doc(db, 'presence', uid));
    } catch (err) {
      console.warn('Failed to delete chat and message data:', err);
    }

    try {
      // Kerzenraum (one room per event, docs/chat.md): own messages and cooldown markers.
      const candleRooms = await getDocs(collection(db, 'event_chats'));
      for (const room of candleRooms.docs) {
        const own = await getDocs(
          query(collection(room.ref, 'messages'), where('authorUid', '==', uid))
        );
        await Promise.all(own.docs.map((m) => deleteDoc(m.ref)));
        // Can be denied for rooms that are closed by the flag; then the entry just stays.
        await dropMyReactions(collection(room.ref, 'messages')).catch((err) =>
          console.warn('Failed to delete Kerzenraum reactions:', err)
        );
        await deleteDoc(doc(room.ref, 'members', uid));
      }
    } catch (err) {
      console.warn('Failed to delete Kerzenraum messages:', err);
    }

    try {
      // "Tribe verbindet." reports and their rate-limit marker. The cards live under
      // users/{uid}/ (emptied above); onCommunityStoryDeleted removes them as well.
      const stories = await getDocs(
        query(collection(db, 'community_stories'), where('uid', '==', uid))
      );
      await Promise.all(stories.docs.map((s) => deleteDoc(s.ref)));
      await deleteDoc(doc(db, 'community_story_limits', uid));
    } catch (err) {
      console.warn('Failed to delete community stories:', err);
    }

    try {
      const batch = writeBatch(db);
      // Deleting the parent doc does not delete subcollections.
      const favorites = await getDocs(collection(db, 'users', uid, 'favorites'));
      favorites.forEach((fav) => batch.delete(fav.ref));
      const mentions = await getDocs(collection(db, 'users', uid, 'mentions'));
      mentions.forEach((mention) => batch.delete(mention.ref));
      const adminAlerts = await getDocs(collection(db, 'users', uid, 'adminAlerts'));
      adminAlerts.forEach((alert) => batch.delete(alert.ref));
      const pushTokens = await getDocs(collection(db, 'users', uid, 'pushTokens'));
      pushTokens.forEach((token) => batch.delete(token.ref));
      batch.delete(doc(db, 'users', uid, 'seen', 'review'));
      batch.delete(doc(db, 'users', uid, 'publicProfile', 'data'));
      batch.delete(doc(db, 'users', uid));
      await batch.commit();
    } catch (err) {
      console.warn('Failed to delete profile doc:', err);
    }

    await deleteUser(current);
    await signOut(auth);
  };

  return {
    user,
    loading,
    role,
    staffRegionIds,
    emailVerified,
    canCreateEvents,
    register,
    login,
    loginWithGoogle,
    logout,
    resetPassword,
    reauthenticate,
    reauthenticateWithGoogle,
    changeEmail,
    deleteAccount,
    resendVerificationEmail,
    refreshEmailVerified,
    isGoogleUser: isGoogleProviderUser(user),
  };
}
