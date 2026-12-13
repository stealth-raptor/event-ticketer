import { screen, waitFor } from '@testing-library/react';
import { delay, http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, apiError } from './support/api.js';
import { ada, person, renderApp, storedSession } from './support/render.js';
import { server } from './support/server.js';

const session = { user: ada, token: 'new-token' };
const onEvents = () => screen.findByRole('heading', { name: "What's on" });

beforeEach(() => {
  server.use(http.get(api('/events'), () => Response.json({ events: [] })));
});

async function logIn(user = person()) {
  await user.type(screen.getByLabelText('Email'), 'ada@example.com');
  await user.type(screen.getByLabelText('Password'), 'correct horse');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  return user;
}

describe('login and register', () => {
  it('sends visitors without a session to the login form', async () => {
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('registers, keeps the session and opens the events', async () => {
    let sent: unknown;
    server.use(
      http.post(api('/auth/register'), async ({ request }) => {
        sent = await request.json();
        return Response.json(session, { status: 201 });
      }),
    );
    renderApp('/register');
    const user = person();

    await user.type(screen.getByLabelText('Name'), 'Ada');
    await user.type(screen.getByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await onEvents()).toBeInTheDocument();
    expect(sent).toEqual({ name: 'Ada', email: 'ada@example.com', password: 'correct horse' });
    expect(storedSession()).toContain('new-token');
  });

  it('logs in and can log out again', async () => {
    server.use(http.post(api('/auth/login'), () => Response.json(session)));
    renderApp('/login');
    const user = await logIn();
    await onEvents();

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('shows a wrong password message in the form', async () => {
    server.use(
      http.post(api('/auth/login'), () =>
        apiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
      ),
    );
    renderApp('/login');

    await logIn();

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('puts each validation message next to its field', async () => {
    server.use(
      http.post(api('/auth/register'), () =>
        apiError(
          400,
          'VALIDATION_ERROR',
          'email must be a valid email address; password must be at least 8 characters',
        ),
      ),
    );
    renderApp('/register');

    await person().click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
        'Must be a valid email address',
      ),
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Must be at least 8 characters',
    );
    expect(screen.getByLabelText('Email')).toBeInvalid();
    expect(screen.getByLabelText('Name')).toBeValid();
  });

  it('shows a taken email next to the email field', async () => {
    server.use(
      http.post(api('/auth/register'), () =>
        apiError(409, 'EMAIL_TAKEN', 'An account with this email already exists'),
      ),
    );
    renderApp('/register');

    await person().click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
        'An account with this email already exists',
      ),
    );
  });

  it('sends one request however often the button is pressed', async () => {
    let requests = 0;
    server.use(
      http.post(api('/auth/login'), async () => {
        requests += 1;
        await delay(50);
        return Response.json(session);
      }),
    );
    renderApp('/login');
    const user = await logIn();

    const button = screen.getByRole('button', { name: /log in|please wait/i });
    expect(button).toBeDisabled();
    await user.click(button);
    await onEvents();

    expect(requests).toBe(1);
  });
});
