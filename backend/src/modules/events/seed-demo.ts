import type { EventRecord, EventRepository } from './events.repository.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// code, name, venue, category, starts after, price in rupees, total seats, seats left
type DemoEvent = [string, string, string, EventRecord['category'], number, number, number, number];

const demoEvents: DemoEvent[] = [
  ['DEMO-SOON', 'Open Mic Night', 'The Habitat, Mumbai', 'other', 15 * MINUTE, 299, 80, 23],
  ['DEMO-SITAR', 'Sitar at Sundown', 'Nehru Centre, Mumbai', 'concert', 3 * DAY, 800, 400, 212],
  ['DEMO-IPL', 'T20 Derby Night', 'Wankhede Stadium, Mumbai', 'sports', 6 * DAY, 2500, 30000, 1840],
  ['DEMO-INDIE', 'Indie Monsoon Sessions', 'Phoenix Arena, Pune', 'concert', 9 * DAY, 1499, 2500, 0],
  ['DEMO-TUGHLAQ', 'Tughlaq', 'Ranga Shankara, Bengaluru', 'theatre', 12 * DAY, 450, 300, 96],
  ['DEMO-JSCONF', 'JS Summit India', 'KTPO, Bengaluru', 'conference', 16 * DAY, 3999, 1200, 640],
  ['DEMO-KABADDI', 'Pro Kabaddi Finals', 'Gachibowli Stadium, Hyderabad', 'sports', 20 * DAY, 600, 5000, 3100],
  ['DEMO-CARNATIC', 'Margazhi Carnatic Evening', 'Music Academy, Chennai', 'concert', 25 * DAY, 700, 1400, 9],
  ['DEMO-QAWWALI', 'Qawwali under the Stars', 'Sunder Nursery, New Delhi', 'concert', 31 * DAY, 1200, 900, 415],
  ['DEMO-STARTUP', 'Founders Forum', 'Pragati Maidan, New Delhi', 'conference', 38 * DAY, 2000, 2000, 1250],
  ['DEMO-NATYA', 'Nrityagram Dance Recital', 'Tata Theatre, Mumbai', 'theatre', 45 * DAY, 950, 1000, 530],
  ['DEMO-FOOD', 'Kolkata Food Carnival', 'Eco Park, Kolkata', 'other', 52 * DAY, 250, 6000, 4700],
];

/**
 * Adds the demo events, or moves their dates forward if they are already there.
 * Seat counts of existing events are left alone, so bookings stay consistent.
 */
export async function seedDemoEvents(events: EventRepository, now: Date): Promise<void> {
  await events.upsertSchedule(
    demoEvents.map(([eventCode, name, venue, category, startsAfter, rupees, total, left]) => ({
      eventCode,
      name,
      venue,
      category,
      startsAt: new Date(now.getTime() + startsAfter),
      priceCents: rupees * 100,
      totalSeats: total,
      seatsAvailable: left,
    })),
  );
}
