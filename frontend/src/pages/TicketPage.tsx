import { QRCodeSVG } from 'qrcode.react';
import { Link, useParams } from 'react-router';
import { LoadState } from '../components/Status.js';
import { heading, primaryButton } from '../components/styles.js';
import { Ticket } from '../components/Ticket.js';
import { useBookings } from '../lib/bookings.js';
import { formatPrice } from '../lib/format.js';
import type { Booking } from '../lib/types.js';

function TicketStub({ booking }: { booking: Booking }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full items-end justify-between gap-3">
        <p className="font-semibold">
          {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
        </p>
        <p className="text-right">
          <span className="block text-xs font-bold uppercase tracking-[0.2em]">Total</span>
          <span className="font-display text-3xl">{formatPrice(booking.totalPrice)}</span>
        </p>
      </div>
      {booking.status === 'cancelled' ? (
        <p className="-rotate-12 rounded-md border-4 border-accent px-4 py-1 font-display text-5xl uppercase tracking-widest text-accent">
          Cancelled
        </p>
      ) : (
        <>
          <QRCodeSVG
            value={booking.id}
            size={192}
            marginSize={4}
            title={`QR code for booking ${booking.id}`}
          />
          <p className="text-center text-xs break-all">{booking.id}</p>
        </>
      )}
    </div>
  );
}

export function TicketPage() {
  const { id } = useParams();
  const { data, error, isPending, isFetching, refetch } = useBookings();
  // Only the user's own bookings are listed, so anyone else's is "not found" too.
  const booking = data?.bookings.find((candidate) => candidate.id === id);
  const back = (
    <Link to="/bookings" className="font-semibold text-accent underline print:hidden">
      Back to my bookings
    </Link>
  );

  if (data && !booking && !isFetching) {
    return (
      <>
        <h1 className={`${heading} mb-4`}>Ticket not found</h1>
        {back}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-sm">
      <h1 className={`${heading} mb-4 print:hidden`}>Your ticket</h1>
      {!booking && (
        <LoadState error={error} isPending={isPending || isFetching} onRetry={() => void refetch()} />
      )}
      {booking && (
        <div className="flex flex-col gap-4">
          <div className="print:rounded-xl print:border-2 print:border-ink">
            <Ticket event={booking.event} stub={<TicketStub booking={booking} />} />
          </div>
          <button
            type="button"
            className={`${primaryButton} print:hidden`}
            onClick={() => window.print()}
          >
            Print ticket
          </button>
        </div>
      )}
      <p className="mt-4">{back}</p>
    </div>
  );
}
