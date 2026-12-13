import { screen, waitFor, within } from '@testing-library/react';
import { delay, http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, apiError } from './support/api.js';
import { anEvent } from './support/events.js';
import { ada, admin, person, renderApp } from './support/render.js';
import { server } from './support/server.js';

let events: ReturnType<typeof anEvent>[];
beforeEach(() => {
  events = [anEvent()];
  server.use(http.get(api('/events'), () => Response.json({ events })));
});

const card = (name = 'Rock Night') => screen.findByRole('article', { name });

async function openNewEvent() {
  const user = person();
  await user.click(await screen.findByRole('button', { name: 'New event' }));
  return { user, dialog: screen.getByRole('dialog', { name: 'New event' }) };
}

async function fillEvent(user: ReturnType<typeof person>, dialog: HTMLElement) {
  const field = (label: string) => within(dialog).getByLabelText(label);
  await user.type(field('Event code'), 'jazz-1');
  await user.type(field('Name'), 'Jazz Night');
  await user.type(field('Venue'), 'River Club, Goa');
  await user.selectOptions(field('Category'), 'concert');
  await user.type(field('Starts at'), '2099-07-01T19:30');
  await user.type(field('Price (₹)'), '750.50');
  await user.type(field('Seats available'), '120');
}

describe('admin page', () => {
  it('is not offered to ordinary users', async () => {
    renderApp('/admin', { as: ada });

    expect(await screen.findByRole('heading', { name: "What's on" })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('adds an event, sending the local time with its zone', async () => {
    let sent: unknown;
    server.use(
      http.post(api('/events'), async ({ request }) => {
        sent = await request.json();
        events = [...events, anEvent({ id: 'e2', name: 'Jazz Night' })];
        return Response.json({ event: events[1] }, { status: 201 });
      }),
    );
    renderApp('/admin', { as: admin });
    const { user, dialog } = await openNewEvent();

    await fillEvent(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Add event' }));

    expect(await card('Jazz Night')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent).toEqual({
      eventCode: 'jazz-1',
      name: 'Jazz Night',
      venue: 'River Club, Goa',
      category: 'concert',
      // 19:30 in India.
      startsAt: '2099-07-01T14:00:00.000Z',
      price: 750.5,
      seatsAvailable: 120,
    });
  });

  it('shows server errors next to their fields, never sending blanks as zero', async () => {
    let sent: Record<string, unknown> = {};
    server.use(
      http.post(api('/events'), async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return apiError(
          400,
          'VALIDATION_ERROR',
          'price must be a number from 0 to 1000000; seatsAvailable must be a whole number from 1 to 100000',
        );
      }),
    );
    renderApp('/admin', { as: admin });
    const { user, dialog } = await openNewEvent();

    await user.click(within(dialog).getByRole('button', { name: 'Add event' }));

    await waitFor(() =>
      expect(within(dialog).getByLabelText('Price (₹)')).toHaveAccessibleDescription(
        'Must be a number from 0 to 1000000',
      ),
    );
    expect(within(dialog).getByLabelText('Seats available')).toBeInvalid();
    expect(sent).not.toHaveProperty('price');
    expect(sent).not.toHaveProperty('seatsAvailable');
  });

  it('shows a taken code under the code field, and saves once per press', async () => {
    let requests = 0;
    server.use(
      http.post(api('/events'), async () => {
        requests += 1;
        await delay(50);
        return apiError(409, 'EVENT_CODE_TAKEN', 'An event with this code already exists');
      }),
    );
    renderApp('/admin', { as: admin });
    const { user, dialog } = await openNewEvent();

    await user.dblClick(within(dialog).getByRole('button', { name: 'Add event' }));

    await waitFor(() =>
      expect(within(dialog).getByLabelText('Event code')).toHaveAccessibleDescription(
        'An event with this code already exists',
      ),
    );
    expect(requests).toBe(1);
  });

  it('edits an event without offering its seats', async () => {
    let sent: unknown;
    server.use(
      http.put(api('/events/e1'), async ({ request }) => {
        sent = await request.json();
        events = [anEvent({ name: 'Rock Night II' })];
        return Response.json({ event: events[0] });
      }),
    );
    renderApp('/admin', { as: admin });
    const user = person();
    await user.click(within(await card()).getByRole('button', { name: 'Edit Rock Night' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit Rock Night' });
    expect(within(dialog).getByLabelText('Starts at')).toHaveValue('2099-06-01T19:00');
    expect(within(dialog).queryByLabelText('Seats available')).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Name'), ' II');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await card('Rock Night II')).toBeInTheDocument();
    expect(sent).toEqual({
      eventCode: 'ROCK-1',
      name: 'Rock Night II',
      venue: 'Town Hall, Pune',
      category: 'concert',
      startsAt: '2099-06-01T13:30:00.000Z',
      price: 1499,
    });
  });

  it('deletes only after a confirmation', async () => {
    let deleted = false;
    server.use(
      http.delete(api('/events/e1'), () => {
        deleted = true;
        events = [];
        return new Response(null, { status: 204 });
      }),
    );
    renderApp('/admin', { as: admin });
    const user = person();
    const ticket = await card();

    await user.click(within(ticket).getByRole('button', { name: 'Delete Rock Night' }));
    expect(deleted).toBe(false);
    await user.click(within(ticket).getByRole('button', { name: 'Yes, delete' }));

    expect(await screen.findByText('No upcoming events yet.')).toBeInTheDocument();
  });

  it('does not delete on a double press of Delete', async () => {
    let requests = 0;
    server.use(
      http.delete(api('/events/e1'), () => {
        requests += 1;
        return new Response(null, { status: 204 });
      }),
    );
    renderApp('/admin', { as: admin });
    const user = person();
    const ticket = await card();

    await user.dblClick(within(ticket).getByRole('button', { name: 'Delete Rock Night' }));

    // The safe answer takes focus, so a second Enter keeps the event too.
    expect(within(ticket).getByRole('button', { name: 'Keep it' })).toHaveFocus();
    expect(requests).toBe(0);
  });

  it('shows why an event cannot be deleted', async () => {
    server.use(
      http.delete(api('/events/e1'), () =>
        apiError(409, 'EVENT_HAS_BOOKINGS', 'This event has bookings and cannot be deleted'),
      ),
    );
    renderApp('/admin', { as: admin });
    const user = person();
    const ticket = await card();

    await user.click(within(ticket).getByRole('button', { name: 'Delete Rock Night' }));
    await user.click(within(ticket).getByRole('button', { name: 'Yes, delete' }));

    expect(await within(ticket).findByRole('alert')).toHaveTextContent(
      'This event has bookings and cannot be deleted',
    );
  });

  it('adds seats and shows a refusal next to the box', async () => {
    let sent: unknown;
    server.use(
      http.post(api('/events/e1/add-seats'), async ({ request }) => {
        sent = await request.json();
        events = [anEvent({ totalSeats: 150, seatsAvailable: 90 })];
        return Response.json({ event: events[0] });
      }),
    );
    renderApp('/admin', { as: admin });
    const user = person();
    const ticket = await card();
    const box = within(ticket).getByLabelText('Seats to add');
    const add = within(ticket).getByRole('button', { name: 'Add seats to Rock Night' });

    await user.type(box, '50');
    await user.click(add);

    expect(await within(ticket).findByText('90 of 150 seats left')).toBeInTheDocument();
    expect(sent).toEqual({ seats: 50 });
    expect(box).toHaveValue(null);

    server.use(
      http.post(api('/events/e1/add-seats'), () =>
        apiError(400, 'VALIDATION_ERROR', 'seats must be a whole number from 1 to 100000'),
      ),
    );
    await user.click(add);

    await waitFor(() =>
      expect(box).toHaveAccessibleDescription('Must be a whole number from 1 to 100000'),
    );
  });
});
