import { useId, type ReactNode } from 'react';
import { formatDateTime } from '../lib/format.js';
import type { EventSummary } from '../lib/types.js';

const notch = 'absolute -top-3 size-6 rounded-full bg-ink print:hidden';

/** An event shaped like a ticket: details above, a tear-off stub below. */
export function Ticket({
  event,
  children,
  stub,
}: {
  event: EventSummary;
  children?: ReactNode;
  stub: ReactNode;
}) {
  const titleId = useId();

  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col overflow-hidden rounded-xl bg-paper text-ink"
    >
      <div className="flex-1 p-5">
        <p className="text-xs font-bold uppercase tracking-[0.2em]">{event.category}</p>
        <h2 id={titleId} className="font-display text-3xl leading-tight tracking-wide break-words">
          {event.name}
        </h2>
        <p className="font-semibold break-words">{event.venue}</p>
        <p>
          <time dateTime={event.startsAt}>{formatDateTime(event.startsAt)}</time>
        </p>
        {children}
      </div>
      <div className="relative border-t-2 border-dashed border-ink/40 p-5">
        <span aria-hidden="true" className={`${notch} -left-3`} />
        <span aria-hidden="true" className={`${notch} -right-3`} />
        {stub}
      </div>
    </article>
  );
}

export const ticketGrid = 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3';
