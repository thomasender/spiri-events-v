import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { sortReports } from '../utils/releaseNotes';

/** A year of weekly reports is plenty for the tab. */
const MAX_REPORTS = 60;

/**
 * Super-Admin tab "Was ist neu?": the weekly release notes, newest first.
 * One-shot read (no live listener); `refresh` reads again.
 */
export function useReleaseNotes() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getDocs(
      query(collection(db, 'release_notes'), orderBy('periodEnd', 'desc'), limit(MAX_REPORTS))
    )
      .then((snap) => {
        if (cancelled) return;
        setReports(sortReports(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load release notes', err);
        setError(err);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  return { reports, loading, error, refresh };
}
