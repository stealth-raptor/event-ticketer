// price_cents is int4, so MAX_PRICE_CENTS must stay below 2147483647. A booking
// total (price * tickets) is a bigint and must stay a safe JavaScript integer:
// MAX_PRICE_CENTS * MAX_TOTAL_SEATS is 1e13, far below 9e15.
export const MAX_PRICE_CENTS = 100_000_000;
export const MAX_TOTAL_SEATS = 100_000;
