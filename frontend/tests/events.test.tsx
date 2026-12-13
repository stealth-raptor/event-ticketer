import { act, screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { api, apiError } from './support/api.js';
import { anEvent } from './support/events.js';
import { ada, person, renderApp, storedSession } from './support/render.js';
import { server } from './support/server.js';

const listing = (...events: object[]) =>
  http.get(api('/events'), () => Response.json({ events }));
const card = (name: string) => screen.findByRole('article', { name });

describe('events page', () => {
  it('shows each event as a ticket', async () => {
    server.use(listing(anEvent()));
    renderApp('/', { as: ada });

    const ticket = await card('Rock Night');

    expect(ticket).toHaveTextContent('Town Hall, Pune');
    expect(ticket).toHaveTextContent('₹1,499');
    expect(ticket).toHaveTextContent('40 seats left');
    // 13:30 UTC is 7 pm in India.
    expect(ticket).toHaveTextContent(/1 Jun.*2099.*7:00/);
    expect(
      within(ticket).getByRole('button', { name: 'Book tickets for Rock Night' }),
    ).toBeEnabled();
  });

  it('shows paise with two digits', async () => {
    server.use(listing(anEvent({ price: 120.5 })));
    renderApp('/', { as: ada });

    expect(await card('Rock Night')).toHaveTextContent('₹120.50');
  });

  it('disables booking for sold out and started events', async () => {
    server.use(
      listing(
        anEvent({ id: 'e1', name: 'Full House', seatsAvailable: 0 }),
        anEvent({ id: 'e2', name: 'Old Show', startsAt: '2020-01-01T00:00:00.000Z' }),
      ),
    );
    renderApp('/', { as: ada });

    const full = within(await card('Full House')).getByRole('button');
    const old = within(await card('Old Show')).getByRole('button');

    expect(full).toBeDisabled();
    expect(full).toHaveTextContent('Sold out');
    expect(old).toBeDisabled();
    expect(old).toHaveTextContent('Started');
  });

  it('disables booking by itself when the start time passes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
    server.use(listing(anEvent({ startsAt: '2026-01-01T12:01:00.000Z' })));
    renderApp('/', { as: ada });
    const button = within(await card('Rock Night')).getByRole('button');
    expect(button).toBeEnabled();

    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Started');
  });

  it('searches with the filled filters, sending dates with their time zone', async () => {
    let query: URLSearchParams | undefined;
    server.use(
      listing(anEvent()),
      http.get(api('/events/search'), ({ request }) => {
        query = new URL(request.url).searchParams;
        return Response.json({ events: [] });
      }),
    );
    renderApp('/', { as: ada });
    const user = person();
    await card('Rock Night');

    await user.type(screen.getByLabelText('Name'), 'jazz');
    await user.selectOptions(screen.getByLabelText('Category'), 'theatre');
    await user.type(screen.getByLabelText('From'), '2026-04-01');
    await user.type(screen.getByLabelText('To'), '2026-04-02');
    await user.type(screen.getByLabelText('Max price (₹)'), '2000');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText('No events match your search.')).toBeInTheDocument();
    // The whole of both days, in India, written as UTC instants.
    expect(Object.fromEntries(query!)).toEqual({
      name: 'jazz',
      category: 'theatre',
      from: '2026-03-31T18:30:00.000Z',
      to: '2026-04-02T18:29:59.999Z',
      maxPrice: '2000',
    });

    await user.click(screen.getByRole('button', { name: 'Clear' }));

    expect(await card('Rock Night')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });

  it('shows a filter error next to its field', async () => {
    server.use(
      listing(),
      http.get(api('/events/search'), () =>
        apiError(400, 'VALIDATION_ERROR', 'minPrice must not be above maxPrice'),
      ),
    );
    renderApp('/', { as: ada });
    const user = person();

    await user.type(screen.getByLabelText('Min price (₹)'), '500');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Min price (₹)')).toHaveAccessibleDescription(
        'Must not be above maxPrice',
      ),
    );
  });

  it('offers to try again when the list cannot be loaded', async () => {
    server.use(http.get(api('/events'), () => apiError(500, 'INTERNAL_ERROR', 'Something broke')));
    renderApp('/', { as: ada });
    expect(await screen.findByRole('alert')).toHaveTextContent('Something broke');

    server.use(listing(anEvent()));
    await person().click(screen.getByRole('button', { name: 'Try again' }));

    expect(await card('Rock Night')).toBeInTheDocument();
  });

  it('logs out when the server rejects the token', async () => {
    server.use(
      http.get(api('/events'), () => apiError(401, 'UNAUTHENTICATED', 'Authentication required')),
    );
    renderApp('/', { as: ada });

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });
});
