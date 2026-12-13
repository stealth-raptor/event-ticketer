import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import type { Hold } from './types.js';

/** A hold with its end on this browser's clock, which may differ from the server's. */
export type LiveHold = Hold & { deadline: number };

export const withDeadline = (hold: Hold): LiveHold => ({
  ...hold,
  deadline: Date.now() + hold.expiresInSeconds * 1000,
});

export const releaseHold = (id: string) => api(`/holds/${id}/release`, 'POST');

/** The user's unfinished holds, so that they survive a refresh. */
export function useHolds() {
  return useQuery({
    queryKey: ['holds'],
    queryFn: async () => (await api<{ holds: Hold[] }>('/holds/me')).holds.map(withDeadline),
  });
}

/** Marks everything a booking or hold changes as out of date. */
export function useRefreshSeats() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['events', 'holds', 'bookings']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}
