import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LoadState } from '../components/Status.js';
import { heading } from '../components/styles.js';
import { ticketGrid } from '../components/Ticket.js';
import { api, ApiError } from '../lib/api.js';
import { useHolds } from '../lib/holds.js';
import { formErrors } from '../lib/formErrors.js';
import type { TicketedEvent } from '../lib/types.js';
import { useNow } from '../lib/useNow.js';
import { BookDialog } from './BookDialog.js';
import { EventCard } from './EventCard.js';
import { EventFilters, filterFields } from './EventFilters.js';

export function EventsPage() {
  const [query, setQuery] = useState('');
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['events', query],
    queryFn: () =>
      api<{ events: TicketedEvent[] }>(query ? `/events/search?${query}` : '/events'),
    placeholderData: keepPreviousData,
  });
  const events = data?.events ?? [];
  // The event being booked, kept in case a refetch drops it from the list.
  const [selected, setSelected] = useState<TicketedEvent | null>(null);
  const booking = events.find((event) => event.id === selected?.id) ?? selected;
  const holds = useHolds().data ?? [];
  const now = useNow([
    ...[...events, ...(booking ? [booking] : [])].map((event) => event.startsAt),
    ...holds.map((hold) => new Date(hold.deadline).toISOString()),
  ]);
  const holdFor = (eventId: string) =>
    holds.find((hold) => hold.eventId === eventId && hold.deadline > now);

  // A rejected filter is shown in the form; anything else is a loading problem.
  const badFilter = error instanceof ApiError && error.status === 400 ? error : null;

  return (
    <>
      <h1 className={`${heading} mb-4`}>What's on</h1>
      <EventFilters errors={formErrors(badFilter, filterFields)} onSearch={setQuery} />
      <LoadState
        error={badFilter ? null : error}
        isPending={isPending}
        onRetry={() => void refetch()}
      />
      <p role="status" className="sr-only">
        {data ? `${events.length} events shown` : ''}
      </p>
      {data && events.length === 0 && (
        <p>{query ? 'No events match your search.' : 'No upcoming events yet.'}</p>
      )}
      <div className={ticketGrid}>
        {events.map((event) => (
          <EventCard
            key={event.id}
            event={event}
            now={now}
            held={holdFor(event.id)?.tickets}
            onBook={() => setSelected(event)}
          />
        ))}
      </div>
      {booking && (
        <BookDialog
          key={booking.id}
          event={booking}
          now={now}
          resumed={holdFor(booking.id)}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
