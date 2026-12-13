import { screen, within } from '@testing-library/react';
import { http } from 'msw';
import { QRCodeSVG } from 'qrcode.react';
import { renderToStaticMarkup } from 'react-dom/server';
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

beforeEach(() => {
  server.use(
    http.get(api('/bookings/me'), () =>
      Response.json({
        bookings: [
          aBooking(),
          aBooking({ id: 'b2', status: 'cancelled' }, { name: 'Dropped' }),
        ],
      }),
    ),
  );
});

/** The squares of a QR code, to compare what two codes say. */
const squares = (code: ParentNode) =>
  [...code.querySelectorAll('path')].map((path) => path.getAttribute('d'));

function squaresFor(value: string) {
  const holder = document.createElement('div');
  holder.innerHTML = renderToStaticMarkup(<QRCodeSVG value={value} marginSize={4} />);
  return squares(holder);
}

const ticket = (name = 'Rock Night') => screen.findByRole('article', { name });

describe('ticket page', () => {
  it('is linked from each booking', async () => {
    renderApp('/bookings', { as: ada });
    const user = person();
    expect(
      await screen.findByRole('link', { name: 'View ticket for Dropped' }),
    ).toHaveAttribute('href', '/bookings/b2/ticket');

    await user.click(screen.getByRole('link', { name: 'View ticket for Rock Night' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Your ticket' })).toBeVisible();
    expect(await ticket()).toBeVisible();
  });

  it('shows the event, venue, date, ticket count and total', async () => {
    renderApp('/bookings/b1/ticket', { as: ada });

    const stub = await ticket();

    expect(stub).toHaveTextContent('Town Hall, Pune');
    expect(within(stub).getByRole('time')).toHaveAttribute('datetime', '2099-06-01T13:30:00.000Z');
    expect(stub).toHaveTextContent('2 tickets');
    expect(stub).toHaveTextContent('₹2,998');
  });

  it('has a QR code of the booking id', async () => {
    renderApp('/bookings/b1/ticket', { as: ada });

    const code = await screen.findByRole('img', { name: 'QR code for booking b1' });

    expect(squares(code)).toEqual(squaresFor('b1'));
    expect(squares(code)).not.toEqual(squaresFor('b2'));
  });

  it('stamps a cancelled booking and gives it no QR code', async () => {
    renderApp('/bookings/b2/ticket', { as: ada });

    const stub = await ticket('Dropped');

    expect(stub).toHaveTextContent('Cancelled');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('can be printed', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderApp('/bookings/b1/ticket', { as: ada });
    await ticket();

    await person().click(screen.getByRole('button', { name: 'Print ticket' }));

    expect(print).toHaveBeenCalledOnce();
    print.mockRestore();
  });

  it('says so when the id is not one of the user’s bookings', async () => {
    renderApp('/bookings/nope/ticket', { as: ada });

    expect(await screen.findByRole('heading', { name: 'Ticket not found' })).toBeVisible();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my bookings' })).toHaveAttribute(
      'href',
      '/bookings',
    );
  });

  it('shows a loading failure, not "not found"', async () => {
    server.use(
      http.get(api('/bookings/me'), () => apiError(500, 'INTERNAL_ERROR', 'Something went wrong')),
    );
    renderApp('/bookings/b1/ticket', { as: ada });

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.queryByText('Ticket not found')).not.toBeInTheDocument();
  });
});
