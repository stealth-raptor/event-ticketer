import { NavLink, Outlet } from 'react-router';
import { setSession, useSession } from '../lib/session.js';
import { quietButton } from './styles.js';

const link = ({ isActive }: { isActive: boolean }) =>
  `rounded px-1 py-2 font-semibold uppercase tracking-wide ${isActive ? 'text-accent underline underline-offset-8' : ''}`;

export function Layout() {
  const session = useSession();

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:bg-ink focus:p-3">
        Skip to content
      </a>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b-2 border-dashed border-paper/30 py-4 print:hidden">
        <NavLink to="/" className="font-display text-3xl tracking-widest text-accent">
          Box Office
        </NavLink>
        {session && (
          <nav aria-label="Main" className="flex flex-wrap items-center gap-2 text-sm sm:gap-4">
            <NavLink to="/" end className={link}>
              Events
            </NavLink>
            <NavLink to="/bookings" className={link}>
              My bookings
            </NavLink>
            {session.user.role === 'admin' && (
              <NavLink to="/admin" className={link}>
                Admin
              </NavLink>
            )}
            <button type="button" className={quietButton} onClick={() => setSession(null)}>
              Log out
            </button>
          </nav>
        )}
      </header>
      <main id="main" className="pt-8">
        <Outlet />
      </main>
    </div>
  );
}
