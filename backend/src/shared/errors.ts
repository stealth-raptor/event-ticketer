import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { describeError } from './describe-error.js';

/** Writes the one error shape that every API response uses. */
export function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

/** Catches requests that no route matched. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, 'NOT_FOUND', 'Route not found');
};

/** Last resort for thrown errors. Details stay on the server, without user data. */
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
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
