import { http } from 'msw';
import { setupServer } from 'msw/node';
import { api } from './api.js';

/**
 * Each test adds the handlers it needs with server.use(). The events page always
 * asks for the user's holds, so there are none unless a test says otherwise.
 */
export const server = setupServer(http.get(api('/holds/me'), () => Response.json({ holds: [] })));
