import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { AppError } from './app-error.js';
import { describeError } from './describe-error.js';

/** Writes the one error shape that every API response uses. */
export function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

/** Catches requests that no route matched. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, 'NOT_FOUND', 'Route not found');
};

const unsupported = [415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported charset or encoding'] as const;

// Client mistakes reported by express.json(), keyed by the error's `type`.
const bodyErrors = new Map<unknown, readonly [status: number, code: string, message: string]>([
  ['entity.parse.failed', [400, 'INVALID_JSON', 'Request body is not valid JSON']],
  ['entity.too.large', [413, 'PAYLOAD_TOO_LARGE', 'Request body is too large']],
  ['charset.unsupported', unsupported],
  ['encoding.unsupported', unsupported],
]);

/** Last resort for thrown errors. Details stay on the server, without user data. */
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const bodyError = bodyErrors.get(error?.type);
  if (bodyError) {
    sendError(res, ...bodyError);
    return;
  }

  if (error instanceof AppError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }

  // Other client mistakes that Express reports, such as a malformed path.
  if (error?.status >= 400 && error.status < 500) {
    sendError(res, error.status, 'BAD_REQUEST', 'The request could not be read');
    return;
  }

  // req.path leaves out the query string, which may hold anything.
  console.error(`Unhandled error on ${req.method} ${req.path}`, describeError(error));

  // A half-sent response cannot be replaced. Do not call next(error): Express
  // would print the error message, values included.
  if (res.headersSent) {
    res.destroy();
    return;
  }

  sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong');
};
