import { useMutation } from '@tanstack/react-query';
import { useCallback, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Dialog } from '../components/Dialog.js';
import { Field, FormError } from '../components/Field.js';
import { primaryButton, quietButton } from '../components/styles.js';
import { api, ApiError } from '../lib/api.js';
import { formatDateTime, formatPrice } from '../lib/format.js';
import { formErrors } from '../lib/formErrors.js';
import { releaseHold, useRefreshSeats, withDeadline, type LiveHold } from '../lib/holds.js';
import type { Hold, TicketedEvent } from '../lib/types.js';
import { Countdown } from './Countdown.js';

interface Booked {
  booking: { tickets: number; totalPrice: number };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const totalLine = 'flex items-baseline justify-between border-t-2 border-dashed border-ink/40 pt-3';

/** Reserve, then confirm: the seats are held for a few minutes in between. */
export function BookDialog({
  event,
  now,
  resumed,
  onClose,
}: {
  event: TicketedEvent;
  now: number;
  resumed?: LiveHold | undefined;
  onClose: () => void;
}) {
  const [value, setValue] = useState('1');
  const [hold, setHold] = useState(resumed);
  const [expired, setExpired] = useState(false);
  const closed = useRef(false);
  const refresh = useRefreshSeats();
  const tickets = Number(value);
  const counted = Number.isInteger(tickets) && tickets >= 1;

  const reserve = useMutation({
    mutationFn: async () => {
      const made = await api<{ hold: Hold }>(`/events/${event.id}/hold`, 'POST', { tickets });
      // Closed while waiting: nobody is left to confirm these seats.
      if (closed.current) await releaseHold(made.hold.id);
      return withDeadline(made.hold);
    },
    onSuccess: setHold,
    onSettled: refresh,
  });

  const confirm = useMutation({
    mutationFn: (holdId: string) => api<Booked>(`/holds/${holdId}/confirm`, 'POST'),
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : '';
      if (code === 'HOLD_EXPIRED') setExpired(true);
      // Released in another tab, or gone with its event.
      if (code === 'HOLD_NOT_ACTIVE' || code === 'HOLD_NOT_FOUND') setHold(undefined);
    },
    onSettled: refresh,
  });

  const expire = useCallback(() => setExpired(true), []);
  const started = Date.parse(event.startsAt) <= now;

  function close() {
    closed.current = true;
    if (hold && !expired && !confirm.isPending && !confirm.data) {
      // If this fails, the hold runs out by itself.
      void releaseHold(hold.id)
        .catch(() => {})
        .finally(refresh);
    }
    onClose();
  }

  function reserveAgain() {
    setHold(undefined);
    setExpired(false);
    reserve.reset();
    confirm.reset();
  }

  const layout = (content: ReactNode) => (
    <Dialog title={`Book ${event.name}`} onClose={close}>
      <p className="mb-4">
        {event.venue} · {formatDateTime(event.startsAt)}
      </p>
      {content}
    </Dialog>
  );

  if (confirm.data) {
    const { booking } = confirm.data;
    return layout(
      <>
        <p role="status" className="text-lg font-semibold">
          {plural(booking.tickets, 'ticket')} booked for {formatPrice(booking.totalPrice)}. Enjoy
          the show!
        </p>
        <Link to="/bookings" className="mt-3 inline-block font-semibold underline">
          View my bookings
        </Link>
      </>,
    );
  }

  // The keys give each step new buttons, so a second press cannot fall through.
  if (hold && expired) {
    return layout(
      <div key="expired" className="flex flex-col gap-4">
        <FormError message="Your hold has expired. The seats are on sale again." />
        <button type="button" autoFocus className={primaryButton} onClick={reserveAgain}>
          Reserve again
        </button>
      </div>,
    );
  }

  if (hold) {
    return layout(
      <div key="held" className="flex flex-col gap-4">
        {/* Focus lands here, not on a button, so a repeated Enter books nothing. */}
        <p tabIndex={-1} autoFocus className="text-lg font-semibold">
          {plural(hold.tickets, 'seat')} held for you at {formatPrice(hold.unitPrice)} each.
        </p>
        <p className={totalLine}>
          <span className="font-semibold uppercase">Time left</span>
          <Countdown deadline={hold.deadline} onEnd={expire} />
        </p>
        <p className={totalLine}>
          <span className="font-semibold uppercase">Total</span>
          <span className="font-display text-4xl">{formatPrice(hold.totalPrice)}</span>
        </p>
        <FormError message={confirm.error?.message} />
        {started && <p className="font-semibold">This event has started.</p>}
        <div className="flex gap-2">
          <button
            type="button"
            className={`${quietButton} flex-1`}
            disabled={confirm.isPending}
            onClick={close}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`${primaryButton} flex-1`}
            disabled={confirm.isPending || started}
            onClick={() => confirm.mutate(hold.id)}
          >
            {confirm.isPending ? 'Booking…' : 'Confirm booking'}
          </button>
        </div>
      </div>,
    );
  }

  function onSubmit(submitted: FormEvent) {
    submitted.preventDefault();
    if (!reserve.isPending) reserve.mutate();
  }

  const errors = formErrors(reserve.error, ['tickets']);
  const step = (by: number) => setValue(String(Math.max(1, (counted ? tickets : 1) + by)));
  // Multiply in paise so that no rounding error shows.
  const total = counted ? formatPrice((Math.round(event.price * 100) * tickets) / 100) : '—';

  return layout(
    <form key="choose" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <p>
        {formatPrice(event.price)} each · {event.seatsAvailable.toLocaleString('en-IN')} seats left
      </p>
      <FormError message={errors.form ?? confirm.error?.message} />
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
      <p className={totalLine}>
        <span className="font-semibold uppercase">Total</span>
        <output className="font-display text-4xl">{total}</output>
      </p>
      {started && <p className="font-semibold">This event has started.</p>}
      <button
        type="submit"
        className={primaryButton}
        disabled={reserve.isPending || started || event.seatsAvailable === 0}
      >
        {reserve.isPending ? 'Reserving…' : 'Reserve seats'}
      </button>
    </form>,
  );
}
