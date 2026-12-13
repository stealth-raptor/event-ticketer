import { primaryButton } from '../components/styles.js';
import { Ticket } from '../components/Ticket.js';
import { formatPrice } from '../lib/format.js';
import type { TicketedEvent } from '../lib/types.js';

export function EventCard({
  event,
  now,
  onBook,
}: {
  event: TicketedEvent;
  now: number;
  onBook: () => void;
}) {
  const started = Date.parse(event.startsAt) <= now;
  const soldOut = event.seatsAvailable === 0;
  const label = started ? 'Started' : soldOut ? 'Sold out' : 'Book';

  return (
    <Ticket
      event={event}
      stub={
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-display text-3xl">{formatPrice(event.price)}</p>
            <p className="text-sm font-semibold">
              {soldOut ? 'No seats left' : `${event.seatsAvailable.toLocaleString('en-IN')} seats left`}
            </p>
          </div>
          <button
            type="button"
            className={`${primaryButton} min-w-28`}
            disabled={started || soldOut}
            onClick={onBook}
          >
            {label}
            <span className="sr-only">
              {label === 'Book' ? ' tickets for ' : ': '}
              {event.name}
            </span>
          </button>
        </div>
      }
    />
  );
}
