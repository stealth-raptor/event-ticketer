import { act, screen, waitFor, within } from '@testing-library/react';
import { delay, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, apiError } from './support/api.js';
import { anEvent } from './support/events.js';
import { ada, person, renderApp } from './support/render.js';
import { server } from './support/server.js';

const aHold = (tickets = 2, expiresInSeconds = 300) => ({
  id: 'h1',
  eventId: 'e1',
  tickets,
  unitPrice: 1499,
  totalPrice: 1499 * tickets,
  expiresAt: '2099-01-01T00:00:00.000Z',
  expiresInSeconds,
});

let seatsAvailable: number;
/** What was sent to the server, in order. */
let sent: string[];

beforeEach(() => {
  seatsAvailable = 40;
  sent = [];
  server.use(
    http.get(api('/events'), () => Response.json({ events: [anEvent({ seatsAvailable })] })),
    http.post(api('/events/e1/hold'), async ({ request }) => {
      const { tickets } = (await request.json()) as { tickets: number };
      sent.push(`hold ${tickets}`);
      seatsAvailable -= tickets;
      return Response.json({ hold: aHold(tickets) }, { status: 201 });
    }),
    http.post(api('/holds/h1/confirm'), () => {
      sent.push('confirm');
      return Response.json(
        { booking: { id: 'b1', tickets: 2, totalPrice: 2998 } },
        { status: 201 },
      );
    }),
    http.post(api('/holds/h1/release'), () => {
      sent.push('release');
      seatsAvailable = 40;
      return new Response(null, { status: 204 });
    }),
  );
});

const holding = (hold: ReturnType<typeof aHold>) =>
  server.use(http.get(api('/holds/me'), () => Response.json({ holds: [hold] })));

async function openDialog(button = 'Book tickets for Rock Night') {
  const user = person();
  await user.click(await screen.findByRole('button', { name: button }));
  return { user, dialog: screen.getByRole('dialog', { name: 'Book Rock Night' }) };
}

const button = (dialog: HTMLElement, name: string | RegExp) =>
  within(dialog).getByRole('button', { name });
const reserve = (dialog: HTMLElement) => button(dialog, /reserve seats|reserving…/i);

/** Opens the dialog and reserves two seats. */
async function reserveTwo() {
  const opened = await openDialog();
  await opened.user.click(button(opened.dialog, 'More tickets'));
  await opened.user.click(reserve(opened.dialog));
  await within(opened.dialog).findByRole('timer');
  return opened;
}

describe('choosing tickets', () => {
  it('shows a total that follows the count, without reserving anything', async () => {
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();
    const tickets = within(dialog).getByLabelText('Tickets');
    expect(tickets).toHaveValue(1);
    expect(dialog).toHaveTextContent('Total₹1,499');

    await user.click(button(dialog, 'More tickets'));
    expect(dialog).toHaveTextContent('Total₹2,998');
    await user.clear(tickets);
    await user.type(tickets, '5');

    expect(dialog).toHaveTextContent('Total₹7,495');
    expect(sent).toEqual([]);
  });

  it.each([
    [409, 'INSUFFICIENT_SEATS', 'Not enough seats available', 'Not enough seats available'],
    [
      400,
      'VALIDATION_ERROR',
      'tickets must be a whole number of at least 1',
      'Must be a whole number of at least 1',
    ],
  ])('shows a %i %s next to the ticket count', async (status, code, message, shown) => {
    server.use(http.post(api('/events/e1/hold'), () => apiError(status, code, message)));
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.click(reserve(dialog));

    await waitFor(() =>
      expect(within(dialog).getByLabelText('Tickets')).toHaveAccessibleDescription(shown),
    );
  });

  it('shows other refusals inside the dialog', async () => {
    server.use(
      http.post(api('/events/e1/hold'), () =>
        apiError(409, 'EVENT_STARTED', 'This event has already started'),
      ),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.click(reserve(dialog));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This event has already started',
    );
  });

  it('stops when the event starts while the dialog is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
    server.use(
      http.get(api('/events'), () =>
        Response.json({ events: [anEvent({ startsAt: '2026-01-01T12:01:00.000Z' })] }),
      ),
    );
    renderApp('/', { as: ada });
    await screen.findByRole('article');
    act(() => screen.getByRole('button', { name: 'Book tickets for Rock Night' }).click());
    const dialog = screen.getByRole('dialog');

    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(reserve(dialog)).toBeDisabled();
    expect(dialog).toHaveTextContent('This event has started.');
  });
});

describe('a reservation', () => {
  it('is confirmed into a booking', async () => {
    renderApp('/', { as: ada });
    const { user, dialog } = await reserveTwo();
    expect(dialog).toHaveTextContent('2 seats held for you');
    expect(dialog).toHaveTextContent('₹2,998');
    expect(within(dialog).getByRole('timer')).toHaveTextContent(/5:00|4:59/);

    await user.click(button(dialog, 'Confirm booking'));

    expect(await within(dialog).findByText(/2 tickets booked for ₹2,998/)).toBeInTheDocument();
    await user.click(button(dialog, 'Close'));
    expect(sent).toEqual(['hold 2', 'confirm']);
    expect(await screen.findByText('38 seats left')).toBeInTheDocument();
  });

  it('is made and confirmed once however often the buttons are pressed', async () => {
    server.use(
      http.post(api('/events/e1/hold'), async () => {
        sent.push('hold');
        await delay(50);
        return Response.json({ hold: aHold(1) }, { status: 201 });
      }),
      http.post(api('/holds/h1/confirm'), async () => {
        sent.push('confirm');
        await delay(50);
        return Response.json({ booking: { tickets: 1, totalPrice: 1499 } }, { status: 201 });
      }),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.dblClick(reserve(dialog));
    await within(dialog).findByRole('timer');
    await user.dblClick(button(dialog, /confirm booking/i));
    await within(dialog).findByText(/1 ticket booked/);

    expect(sent).toEqual(['hold', 'confirm']);
  });

  it.each([
    ['Cancel', (user: ReturnType<typeof person>, dialog: HTMLElement) =>
      user.click(button(dialog, 'Cancel'))],
    ['Close', (user: ReturnType<typeof person>, dialog: HTMLElement) =>
      user.click(button(dialog, 'Close'))],
    ['Escape', (_user: ReturnType<typeof person>, dialog: HTMLElement) =>
      // jsdom does not turn the Escape key into the dialog's cancel event.
      act(async () => {
        dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      })],
  ])('is released by %s', async (_label, dismiss) => {
    renderApp('/', { as: ada });
    const { user, dialog } = await reserveTwo();

    await dismiss(user, dialog);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(sent).toEqual(['hold 2', 'release']));
    expect(await screen.findByText('40 seats left')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book tickets for Rock Night' })).toHaveFocus();
  });

  it('is released when the dialog closes before the server has answered', async () => {
    server.use(
      http.post(api('/events/e1/hold'), async () => {
        await delay(50);
        sent.push('hold');
        return Response.json({ hold: aHold(1) }, { status: 201 });
      }),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.click(reserve(dialog));
    await user.click(button(dialog, 'Close'));

    await waitFor(() => expect(sent).toEqual(['hold', 'release']));
  });

  it('counts down, then says it has expired and can be made again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    holding(aHold(2, 90));
    renderApp('/', { as: ada });
    await screen.findByRole('button', { name: 'Resume booking for Rock Night' });
    act(() => screen.getByRole('button', { name: 'Resume booking for Rock Night' }).click());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('timer')).toHaveTextContent('1:30');

    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(within(dialog).getByRole('timer')).toHaveTextContent('0:59');

    server.use(http.get(api('/holds/me'), () => Response.json({ holds: [] })));
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Your hold has expired');
    expect(within(dialog).queryByRole('button', { name: 'Confirm booking' })).toBeNull();
    act(() => button(dialog, 'Reserve again').click());
    expect(reserve(dialog)).toBeEnabled();
    expect(sent).toEqual([]);
  });

  it('shows the same message when the server says it has expired', async () => {
    server.use(
      http.post(api('/holds/h1/confirm'), () =>
        apiError(409, 'HOLD_EXPIRED', 'Your hold has expired'),
      ),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await reserveTwo();

    await user.click(button(dialog, 'Confirm booking'));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Your hold has expired');
    expect(button(dialog, 'Reserve again')).toBeEnabled();
  });

  it('can be made afresh if it was released elsewhere', async () => {
    server.use(
      http.post(api('/holds/h1/confirm'), () =>
        apiError(409, 'HOLD_NOT_ACTIVE', 'This hold is no longer active'),
      ),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await reserveTwo();

    await user.click(button(dialog, 'Confirm booking'));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This hold is no longer active',
    );
    expect(reserve(dialog)).toBeEnabled();
  });
});

describe('returning to a reservation', () => {
  it('is offered even when the held seats were the last, without reserving again', async () => {
    seatsAvailable = 0;
    holding(aHold(2, 200));
    renderApp('/', { as: ada });

    const { user, dialog } = await openDialog('Resume booking for Rock Night');

    expect(dialog).toHaveTextContent('2 seats held for you');
    expect(within(dialog).getByRole('timer')).toHaveTextContent(/3:20|3:19/);
    await user.click(button(dialog, 'Confirm booking'));
    await within(dialog).findByText(/2 tickets booked/);
    expect(sent).toEqual(['confirm']);
  });
});
