import type { MiddlewareHandler } from 'hono';

// JSON request logger. One line per request on stdout, structured so
// log shippers can pick it up unchanged. No pino / winston dep — a
// reference service benefits from being obvious.
export function requestLogger(): MiddlewareHandler {
  return async (c, next) => {
    const start = performance.now();
    await next();
    const durationMs = Math.round((performance.now() - start) * 1000) / 1000;
    const line = {
      t: new Date().toISOString(),
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      duration_ms: durationMs,
    };
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(line));
    }
  };
}
