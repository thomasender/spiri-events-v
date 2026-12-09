import { createContext, useContext, useMemo } from 'react';
import { useAuth } from './useAuth';

// "Ansicht als …" (docs/view-as-member.md): a Super-Admin looks at the
// Verwaltung of a member, read only. No identity switch: the Super-Admin stays
// signed in as herself; the pages under the provider read the member's data
// instead of her own and must not write. Value: { uid, role, regionIds,
// displayName, readOnly: true } or null outside the view.
export const ViewAsContext = createContext(null);

export function useViewAs() {
  return useContext(ViewAsContext);
}

/** Error thrown by every write that is attempted inside the read-only view. */
export const READ_ONLY_MESSAGE = 'Nur-Lesen-Ansicht: hier kann nichts geändert werden.';

export function assertWritable(viewAs) {
  if (viewAs?.readOnly) throw new Error(READ_ONLY_MESSAGE);
}

/**
 * Whose Verwaltung the AdminPage tree shows: the member's inside the view
 * (`readOnly: true`), otherwise the signed-in person's (useAuth, unchanged).
 * Use this instead of useAuth in every component and hook of that tree that
 * reads "my" data.
 */
export function useAdminIdentity() {
  const auth = useAuth();
  const viewAs = useViewAs();
  const subjectUser = useMemo(() => (viewAs ? { uid: viewAs.uid } : null), [viewAs]);
  if (!viewAs) return { ...auth, readOnly: false };
  return {
    user: subjectUser,
    role: viewAs.role,
    staffRegionIds: viewAs.regionIds,
    loading: false,
    canCreateEvents: true,
    readOnly: true,
  };
}
