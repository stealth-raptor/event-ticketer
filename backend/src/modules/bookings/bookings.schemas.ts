import { z } from 'zod';

const ticketsMessage = 'must be a whole number of at least 1';

// No upper limit here: asking for more than is left is a 409, not a bad request.
export const bookSchema = z.object(
  {
    tickets: z
      .number({ error: `tickets ${ticketsMessage}` })
      .min(1, `tickets ${ticketsMessage}`)
      .refine(Number.isInteger, `tickets ${ticketsMessage}`),
  },
  { error: 'A JSON body is required' },
);
