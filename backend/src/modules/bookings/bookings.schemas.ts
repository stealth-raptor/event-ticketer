import { z } from 'zod';

const ticketsMessage = 'must be a whole number of at least 1';

// No upper limit here: asking for more than is left is a 409, not a bad request.
export const bookSchema = z.object(
  {
    tickets: z
      .number({ error: ticketsMessage })
      .min(1, ticketsMessage)
      .refine(Number.isInteger, ticketsMessage),
  },
  { error: 'A JSON body is required' },
);
