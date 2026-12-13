// Date inputs give local wall-clock text with no zone. The browser knows the
// zone, so it is applied here and every value leaves as a full ISO instant.

/** For a datetime-local value, such as "2026-04-01T19:00". Empty stays empty. */
export const localToIso = (local: string) => (local ? new Date(local).toISOString() : undefined);

/** For a date value: the first and last instant of that day, locally. */
export const startOfDayIso = (date: string) => localToIso(date && `${date}T00:00:00`);
export const endOfDayIso = (date: string) => localToIso(date && `${date}T23:59:59.999`);

/** An ISO instant as the value of a datetime-local input. */
export function isoToLocal(iso: string): string {
  const date = new Date(iso);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}
