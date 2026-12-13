/** An event as the API returns it, far enough ahead to be bookable. */
export const anEvent = (overrides: object = {}) => ({
  id: 'e1',
  eventCode: 'ROCK-1',
  name: 'Rock Night',
  venue: 'Town Hall, Pune',
  category: 'concert',
  startsAt: '2099-06-01T13:30:00.000Z',
  price: 1499,
  totalSeats: 100,
  seatsAvailable: 40,
  ...overrides,
});
