/** Full URL of an API path, as the app requests it in tests. */
export const api = (path: string) => `http://localhost:5173/api${path}`;

export const apiError = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });
