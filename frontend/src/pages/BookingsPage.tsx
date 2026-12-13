import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { FormError } from '../components/Field.js';
import { LoadState } from '../components/Status.js';
import { heading, primaryButton, quietButton } from '../components/styles.js';
import { Ticket, ticketGrid } from '../components/Ticket.js';
import { api } from '../lib/api.js';
import { useBookings } from '../lib/bookings.js';
import { formatPrice } from '../lib/format.js';
import type { Booking } from '../lib/types.js';
import { useNow } from '../lib/useNow.js';

function BookingCard({ booking, now }: { booking: Booking; now: number }) {
  const [confirming, setConfirming] = useState(false);
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api(`/bookings/${booking.id}/cancel`, 'POST'),
    // Awaited, so the button stays disabled until the list shows the result.
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      setConfirming(false);
    },
  });
  const cancelled = booking.status === 'cancelled';
  const cancellable = !cancelled && Date.parse(booking.event.startsAt) > now;

  return (
    <Ticket
      event={booking.event}
      stub={
        <div className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <p>
              <span className="block font-semibold">
                {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
              </span>
              <span className="font-display text-3xl">{formatPrice(booking.totalPrice)}</span>
            </p>
            <p
              className={`rounded border-2 px-2 font-bold uppercase tracking-widest ${cancelled ? 'border-current line-through opacity-70' : 'border-accent'}`}
            >
              {cancelled ? 'Cancelled' : 'Confirmed'}
            </p>
          </div>
          <Link to={`/bookings/${booking.id}/ticket`} className="font-semibold underline">
            View ticket<span className="sr-only"> for {booking.event.name}</span>
          </Link>
          <FormError message={cancel.error?.message} />
          {cancellable && !confirming && (
            <button type="button" className={quietButton} onClick={() => setConfirming(true)}>
              Cancel booking<span className="sr-only"> for {booking.event.name}</span>
            </button>
          )}
          {cancellable && confirming && (
            <div role="group" aria-label="Confirm cancellation" className="flex flex-wrap gap-2">
              <button
                type="button"
                autoFocus
                className={`${quietButton} flex-1`}
                onClick={() => setConfirming(false)}
              >
                Keep it
              </button>
              <button
                type="button"
                className={`${primaryButton} flex-1`}
                disabled={cancel.isPending}
                onClick={() => cancel.mutate()}
              >
                Yes, cancel
              </button>
            </div>
          )}
        </div>
      }
    />
  );
}

export function BookingsPage() {
  const { data, error, isPending, refetch } = useBookings();
  const bookings = data?.bookings ?? [];
  const now = useNow(bookings.map((booking) => booking.event.startsAt));

  return (
    <>
      <h1 className={`${heading} mb-4`}>My bookings</h1>
      <LoadState error={error} isPending={isPending} onRetry={() => void refetch()} />
      {data && bookings.length === 0 && (
        <p>
          You have no bookings yet.{' '}
          <Link to="/" className="font-semibold text-accent underline">
            Find an event
          </Link>
        </p>
      )}
      <div className={ticketGrid}>
        {bookings.map((booking) => (
          <BookingCard key={booking.id} booking={booking} now={now} />
        ))}
      </div>
    </>
  );
}
