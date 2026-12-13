import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Dialog } from '../components/Dialog.js';
import { Field, FormError } from '../components/Field.js';
import { primaryButton, quietButton } from '../components/styles.js';
import { api } from '../lib/api.js';
import { formatDateTime, formatPrice } from '../lib/format.js';
import { formErrors } from '../lib/formErrors.js';
import type { TicketedEvent } from '../lib/types.js';

interface Booked {
  booking: { tickets: number; totalPrice: number };
}

export function BookDialog({
  event,
  now,
  onClose,
}: {
  event: TicketedEvent;
  now: number;
  onClose: () => void;
}) {
  const [value, setValue] = useState('1');
  const tickets = Number(value);
  const counted = Number.isInteger(tickets) && tickets >= 1;
  const queryClient = useQueryClient();

  const book = useMutation({
    mutationFn: () => api<Booked>(`/events/${event.id}/book`, 'POST', { tickets }),
    // Success or not, the seat count on screen may now be out of date.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
  const errors = formErrors(book.error, ['tickets']);
  const started = Date.parse(event.startsAt) <= now;
  const soldOut = event.seatsAvailable === 0;

  function onSubmit(submitted: FormEvent) {
    submitted.preventDefault();
    if (!book.isPending) book.mutate();
  }

  if (book.data) {
    const { booking } = book.data;
    return (
      <Dialog title={`Book ${event.name}`} onClose={onClose}>
        <p role="status" className="text-lg font-semibold">
          {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} booked for{' '}
          {formatPrice(booking.totalPrice)}. Enjoy the show!
        </p>
        <Link to="/bookings" className="mt-3 inline-block font-semibold underline">
          View my bookings
        </Link>
      </Dialog>
    );
  }

  const step = (by: number) => setValue(String(Math.max(1, (counted ? tickets : 1) + by)));
  // Multiply in paise so that no rounding error shows.
  const total = counted ? formatPrice((Math.round(event.price * 100) * tickets) / 100) : '—';

  return (
    <Dialog title={`Book ${event.name}`} onClose={onClose}>
      <p className="mb-4">
        {event.venue} · {formatDateTime(event.startsAt)}
        <br />
        {formatPrice(event.price)} each · {event.seatsAvailable.toLocaleString('en-IN')} seats left
      </p>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError message={errors.form} />
        <div className="flex items-start gap-2">
          <button
            type="button"
            aria-label="Fewer tickets"
            className={`${quietButton} mt-6`}
            disabled={counted && tickets <= 1}
            onClick={() => step(-1)}
          >
            −
          </button>
          <div className="min-w-0 flex-1">
            <Field
              label="Tickets"
              type="number"
              inputMode="numeric"
              min="1"
              max={event.seatsAvailable}
              value={value}
              onChange={(changed) => setValue(changed.target.value)}
              error={errors.fields.tickets}
            />
          </div>
          <button
            type="button"
            aria-label="More tickets"
            className={`${quietButton} mt-6`}
            disabled={tickets >= event.seatsAvailable}
            onClick={() => step(1)}
          >
            +
          </button>
        </div>
        <p className="flex items-baseline justify-between border-t-2 border-dashed border-ink/40 pt-3">
          <span className="font-semibold uppercase">Total</span>
          <output className="font-display text-4xl">{total}</output>
        </p>
        {started && <p className="font-semibold">This event has started.</p>}
        <button
          type="submit"
          className={primaryButton}
          disabled={book.isPending || started || soldOut}
        >
          {book.isPending ? 'Booking…' : 'Confirm booking'}
        </button>
      </form>
    </Dialog>
  );
}
