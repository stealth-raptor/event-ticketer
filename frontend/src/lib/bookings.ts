import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Booking } from './types.js';

export const useBookings = () =>
  useQuery({
    queryKey: ['bookings'],
    queryFn: () => api<{ bookings: Booking[] }>('/bookings/me'),
  });
