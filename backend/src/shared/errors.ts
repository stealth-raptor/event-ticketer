import type { ErrorRequestHandler, RequestHandler, Response } from 'express';

/** Writes the one error shape that every API response uses. */
export function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

/** Catches requests that no route matched. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, 'NOT_FOUND', 'Route not found');
};

/** Last resort for thrown errors. Details stay on the server. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  // A half-sent response cannot be replaced; let Express close the connection.
  if (res.headersSent) return next(error);

  sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong');
};
