import { primaryButton } from '../components/styles.js';
import { Ticket } from '../components/Ticket.js';
import { formatPrice } from '../lib/format.js';
import type { TicketedEvent } from '../lib/types.js';

export function EventCard({
  event,
  now,
  held,
  onBook,
}: {
  event: TicketedEvent;
  now: number;
  /** Seats this user is holding and has not yet confirmed. */
  held?: number | undefined;
  onBook: () => void;
}) {
  const started = Date.parse(event.startsAt) <= now;
  const soldOut = event.seatsAvailable === 0;
  // A holder can return even when their seats were the last ones.
  const label = started ? 'Started' : held ? 'Resume' : soldOut ? 'Sold out' : 'Book';

  return (
    <Ticket
      event={event}
      stub={
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-display text-3xl">{formatPrice(event.price)}</p>
            <p className="text-sm font-semibold">
              {held
                ? `${held} held for you`
                : soldOut
                  ? 'No seats left'
                  : `${event.seatsAvailable.toLocaleString('en-IN')} seats left`}
            </p>
          </div>
          <button
            type="button"
            className={`${primaryButton} min-w-28`}
            disabled={started || (soldOut && !held)}
            onClick={onBook}
          >
            {label}
            <span className="sr-only">
              {label === 'Book' ? ' tickets for ' : label === 'Resume' ? ' booking for ' : ': '}
              {event.name}
            </span>
          </button>
        </div>
      }
    />
  );
}
