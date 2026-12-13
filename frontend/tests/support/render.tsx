import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../../src/App.js';

export const ada = { id: 'u1', name: 'Ada', email: 'ada@example.com', role: 'user' } as const;
export const admin = { ...ada, id: 'u2', name: 'Grace', role: 'admin' } as const;

export const storedSession = () => localStorage.getItem('box-office.session');

/** Renders the whole app at `path`, signed in as `as` if given. */
export function renderApp(path: string, { as }: { as?: typeof ada | typeof admin } = {}) {
  if (as) {
    localStorage.setItem('box-office.session', JSON.stringify({ token: 'test-token', user: as }));
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** A user who types and clicks; call before using fake timers. */
export const person = () => userEvent.setup();
