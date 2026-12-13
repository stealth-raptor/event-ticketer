import { act, screen, within } from '@testing-library/react';
import { delay, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, apiError } from './support/api.js';
import { anEvent } from './support/events.js';
import { ada, person, renderApp } from './support/render.js';
import { server } from './support/server.js';

const aBooking = (overrides: object = {}, event: object = {}) => ({
  id: 'b1',
  eventId: 'e1',
  tickets: 2,
  unitPrice: 1499,
  totalPrice: 2998,
  status: 'confirmed',
  bookedAt: '2026-01-01T10:00:00.000Z',
  cancelledAt: null,
  event: anEvent(event),
  ...overrides,
});

let bookings: ReturnType<typeof aBooking>[];
beforeEach(() => {
  bookings = [aBooking()];
  server.use(http.get(api('/bookings/me'), () => Response.json({ bookings })));
});

const card = (name = 'Rock Night') => screen.findByRole('article', { name });
const cancelButton = (ticket: HTMLElement) =>
  within(ticket).queryByRole('button', { name: /cancel booking/i });

/** Presses "Cancel booking", then the confirmation. */
async function cancelFirst() {
  const user = person();
  const ticket = await card();
  await user.click(cancelButton(ticket)!);
  const yes = within(ticket).getByRole('button', { name: 'Yes, cancel' });
  return { user, ticket, yes };
}

describe('my bookings page', () => {
  it('shows each booking with its event, tickets, total and status', async () => {
    renderApp('/bookings', { as: ada });

    const ticket = await card();

    expect(ticket).toHaveTextContent('Town Hall, Pune');
    expect(ticket).toHaveTextContent('2 tickets');
    expect(ticket).toHaveTextContent('₹2,998');
    expect(ticket).toHaveTextContent('Confirmed');
  });

  it('offers cancel only for confirmed bookings of events yet to start', async () => {
    bookings = [
      aBooking({ id: 'b1' }, { name: 'Upcoming' }),
      aBooking({ id: 'b2', status: 'cancelled' }, { name: 'Dropped' }),
      aBooking({ id: 'b3' }, { name: 'Over', startsAt: '2020-01-01T00:00:00.000Z' }),
    ];
    renderApp('/bookings', { as: ada });

    expect(cancelButton(await card('Upcoming'))).toBeInTheDocument();
    expect(cancelButton(await card('Dropped'))).not.toBeInTheDocument();
    expect(await card('Dropped')).toHaveTextContent('Cancelled');
    expect(cancelButton(await card('Over'))).not.toBeInTheDocument();
  });

  it('cancels after a confirmation, once', async () => {
    let requests = 0;
    server.use(
      http.post(api('/bookings/b1/cancel'), async () => {
        requests += 1;
        await delay(50);
        bookings = [aBooking({ status: 'cancelled' })];
        return Response.json({ booking: bookings[0] });
      }),
    );
    renderApp('/bookings', { as: ada });
    const { user, ticket, yes } = await cancelFirst();
    expect(requests).toBe(0);

    await user.dblClick(yes);
    expect(yes).toBeDisabled();

    expect(await within(ticket).findByText('Cancelled')).toBeInTheDocument();
    expect(requests).toBe(1);
    expect(cancelButton(ticket)).not.toBeInTheDocument();
  });

  it('keeps the booking when the confirmation is declined', async () => {
    renderApp('/bookings', { as: ada });
    const { user, ticket } = await cancelFirst();

    await user.click(within(ticket).getByRole('button', { name: 'Keep it' }));

    expect(cancelButton(ticket)).toBeInTheDocument();
    expect(ticket).toHaveTextContent('Confirmed');
  });

  it('shows a refusal on the booking it concerns', async () => {
    server.use(
      http.post(api('/bookings/b1/cancel'), () =>
        apiError(409, 'EVENT_STARTED', 'This event has already started'),
      ),
    );
    renderApp('/bookings', { as: ada });
    const { user, ticket, yes } = await cancelFirst();

    await user.click(yes);

    expect(await within(ticket).findByRole('alert')).toHaveTextContent(
      'This event has already started',
    );
  });

  it('withdraws the cancel button when the event starts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
    bookings = [aBooking({}, { startsAt: '2026-01-01T12:01:00.000Z' })];
    renderApp('/bookings', { as: ada });
    const ticket = await card();
    expect(cancelButton(ticket)).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(cancelButton(ticket)).not.toBeInTheDocument();
  });

  it('points to the events when there are no bookings', async () => {
    bookings = [];
    renderApp('/bookings', { as: ada });

    expect(await screen.findByRole('link', { name: 'Find an event' })).toHaveAttribute('href', '/');
  });
});
