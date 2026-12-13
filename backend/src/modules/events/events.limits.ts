// A booking total is stored as int4 cents (at most 2147483647), and one booking
// can take every seat, so MAX_PRICE_CENTS * MAX_TOTAL_SEATS must stay below it.
export const MAX_PRICE_CENTS = 200_000;
export const MAX_TOTAL_SEATS = 10_000;
