import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router';
import { Layout } from './components/Layout.js';
import { useSession } from './lib/session.js';
import { AdminPage } from './pages/AdminPage.js';
import { AuthPage } from './pages/AuthPage.js';
import { BookingsPage } from './pages/BookingsPage.js';
import { EventsPage } from './pages/EventsPage.js';
import { TicketPage } from './pages/TicketPage.js';

function RequireSession() {
  return useSession() ? <Outlet /> : <Navigate to="/login" replace />;
}

// Only hides the page: the API itself refuses writes from ordinary users.
function RequireAdmin() {
  return useSession()?.user.role === 'admin' ? <Outlet /> : <Navigate to="/" replace />;
}

export function App() {
  const session = useSession();
  const queryClient = useQueryClient();

  // Nothing fetched for one user may be shown to the next.
  useEffect(() => {
    if (!session) queryClient.clear();
  }, [session, queryClient]);

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route path="/register" element={<AuthPage key="register" mode="register" />} />
        <Route element={<RequireSession />}>
          <Route path="/" element={<EventsPage />} />
          <Route path="/bookings" element={<BookingsPage />} />
          <Route path="/bookings/:id/ticket" element={<TicketPage />} />
          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<AdminPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
