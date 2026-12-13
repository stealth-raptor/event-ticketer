export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
}

export interface Session {
  token: string;
  user: User;
}

export const categories = ['concert', 'conference', 'sports', 'theatre', 'other'] as const;

export type Category = (typeof categories)[number];

export interface EventSummary {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
}

export interface TicketedEvent extends EventSummary {
  price: number;
  totalSeats: number;
  seatsAvailable: number;
}

export interface Booking {
  id: string;
  eventId: string;
  tickets: number;
  unitPrice: number;
  totalPrice: number;
  status: 'confirmed' | 'cancelled';
  bookedAt: string;
  cancelledAt: string | null;
  event: EventSummary;
}

export interface Hold {
  id: string;
  eventId: string;
  tickets: number;
  unitPrice: number;
  totalPrice: number;
  expiresAt: string;
  expiresInSeconds: number;
}
