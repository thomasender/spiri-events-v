import { useCallback, useSyncExternalStore } from 'react';

/** Whether the CSS media `query` matches right now; false without matchMedia (tests, SSR). */
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => {};
      }
      const list = window.matchMedia(query);
      list.addEventListener?.('change', onChange);
      return () => list.removeEventListener?.('change', onChange);
    },
    [query]
  );
  const read = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? Boolean(window.matchMedia(query)?.matches)
      : false;
  return useSyncExternalStore(subscribe, read, () => false);
}
