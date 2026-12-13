import { useEffect, useState } from 'react';

// setTimeout cannot wait longer than this (about 24 days).
const MAX_DELAY = 2 ** 31 - 1;

/**
 * The current time, updated at the moment each of the given instants passes, so
 * that "started" states change without a reload.
 */
export function useNow(instants: string[]): number {
  const [now, setNow] = useState(() => Date.now());
  const upcoming = instants.map((iso) => Date.parse(iso)).filter((time) => time > now);
  const next = upcoming.length ? Math.min(...upcoming) : undefined;

  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer =
      next === undefined ? undefined : setTimeout(update, Math.min(next - Date.now(), MAX_DELAY));
    // Timers pause in background tabs and sleeping laptops.
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [next, now]);

  return now;
}
