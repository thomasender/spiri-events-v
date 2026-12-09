import { useEffect, useState } from 'react';
import { callable } from '../lib/firebase';

/**
 * Loads the support view of one member via adminGetMemberView (Super-Admins
 * only, every call is written to the Protokoll). Returns { data, loading, error }.
 */
export function useMemberView(uid) {
  const [state, setState] = useState({ data: null, loading: Boolean(uid), error: null });

  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    setState({ data: null, loading: true, error: null });
    callable('adminGetMemberView')({ uid })
      .then((result) => {
        if (!cancelled) setState({ data: result.data ?? null, loading: false, error: null });
      })
      .catch((err) => {
        console.error('Loading the member view failed:', err);
        if (!cancelled) setState({ data: null, loading: false, error: err });
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  return state;
}
