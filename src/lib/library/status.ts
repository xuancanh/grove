/** Whether this reader has an interview account connected, for the collection, book and reader pages. */
import { useEffect, useState } from 'react';
import type { LibraryStatus } from './contract';
import { loadStatus, type LibraryError } from './client';

export type Status = LibraryStatus | 'loading' | 'unavailable' | 'error';

export function useLibraryStatus(): [Status, () => void] {
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadStatus()
      .then((s) => { if (live) setStatus(s); })
      .catch((e: LibraryError) => { if (live) setStatus(e.status === 503 ? 'unavailable' : 'error'); });
    return () => { live = false; };
  }, [attempt]);
  return [status, () => { setStatus('loading'); setAttempt((a) => a + 1); }];
}

/** True only when the account is known to be connected. */
export const isConnected = (s: Status) => typeof s === 'object' && s.connected;
/** True when the reader is known not to be connected (not while loading, or when the check failed). */
export const notConnected = (s: Status) => typeof s === 'object' && !s.connected;
