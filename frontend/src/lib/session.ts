import { useSyncExternalStore } from 'react';
import type { Session } from './types.js';

const KEY = 'box-office.session';
const listeners = new Set<() => void>();
let cache: { raw: string | null; session: Session | null } = { raw: null, session: null };

/** The stored session. The same object is returned until storage changes. */
export function getSession(): Session | null {
  const raw = localStorage.getItem(KEY);
  if (raw !== cache.raw) {
    let session: Session | null = null;
    try {
      session = raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      localStorage.removeItem(KEY);
    }
    cache = { raw, session };
  }
  return cache.session;
}

/** Signs in, or out with null. */
export function setSession(session: Session | null): void {
  if (session) localStorage.setItem(KEY, JSON.stringify(session));
  else localStorage.removeItem(KEY);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Signing out in one tab signs out the others.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export const useSession = () => useSyncExternalStore(subscribe, getSession);
