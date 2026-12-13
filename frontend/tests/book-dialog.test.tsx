import { act, screen, waitFor, within } from '@testing-library/react';
import { delay, http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, apiError } from './support/api.js';
import { anEvent } from './support/events.js';
import { ada, person, renderApp } from './support/render.js';
import { server } from './support/server.js';

let seatsAvailable: number;
beforeEach(() => {
  seatsAvailable = 40;
  server.use(
    http.get(api('/events'), () =>
      Response.json({ events: [anEvent({ seatsAvailable })] }),
    ),
  );
});

const booked = (tickets: number) =>
  Response.json({ booking: { id: 'b1', tickets, totalPrice: 1499 * tickets } }, { status: 201 });

async function openDialog() {
  const user = person();
  await user.click(await screen.findByRole('button', { name: 'Book tickets for Rock Night' }));
  return { user, dialog: screen.getByRole('dialog', { name: 'Book Rock Night' }) };
}

const confirm = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: /confirm booking|booking…/i });

describe('book dialog', () => {
  it('shows a total that follows the ticket count', async () => {
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();
    const tickets = within(dialog).getByLabelText('Tickets');
    expect(tickets).toHaveValue(1);
    expect(dialog).toHaveTextContent('Total₹1,499');

    await user.click(within(dialog).getByRole('button', { name: 'More tickets' }));
    expect(dialog).toHaveTextContent('Total₹2,998');

    await user.clear(tickets);
    await user.type(tickets, '5');
    expect(dialog).toHaveTextContent('Total₹7,495');
  });

  it('books the chosen number and refreshes the seats', async () => {
    let sent: unknown;
    server.use(
      http.post(api('/events/e1/book'), async ({ request }) => {
        sent = await request.json();
        seatsAvailable = 38;
        return booked(2);
      }),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.click(within(dialog).getByRole('button', { name: 'More tickets' }));
    await user.click(confirm(dialog));

    expect(await within(dialog).findByText(/2 tickets booked for ₹2,998/)).toBeInTheDocument();
    expect(sent).toEqual({ tickets: 2 });
    expect(await screen.findByText('38 seats left')).toBeInTheDocument();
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
    server.use(http.post(api('/events/e1/book'), () => apiError(status, code, message)));
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.click(confirm(dialog));

    await waitFor(() =>
      expect(within(dialog).getByLabelText('Tickets')).toHaveAccessibleDescription(shown),
    );
  });

  it('shows other refusals inside the dialog', async () => {
    server.use(
      http.post(api('/events/e1/book'), () =>
        apiError(409, 'EVENT_STARTED', 'This event has already started'),
      ),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.click(confirm(dialog));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This event has already started',
    );
  });

  it('books once however often the button is pressed', async () => {
    let requests = 0;
    server.use(
      http.post(api('/events/e1/book'), async () => {
        requests += 1;
        await delay(50);
        return booked(1);
      }),
    );
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.dblClick(confirm(dialog));
    expect(confirm(dialog)).toBeDisabled();
    await within(dialog).findByText(/1 ticket booked/);

    expect(requests).toBe(1);
  });

  it('stops booking when the event starts while the dialog is open', async () => {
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

    expect(confirm(dialog)).toBeDisabled();
    expect(dialog).toHaveTextContent('This event has started.');
  });

  it('closes and returns focus to the button that opened it', async () => {
    renderApp('/', { as: ada });
    const { user, dialog } = await openDialog();

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book tickets for Rock Night' })).toHaveFocus();
  });
});
