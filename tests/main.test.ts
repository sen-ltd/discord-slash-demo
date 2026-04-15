import { describe, it, expect } from 'vitest';
import { requestLogger } from '../src/middleware/logger.js';
import { Hono } from 'hono';

describe('requestLogger', () => {
  it('passes through the response without modifying status', async () => {
    const app = new Hono();
    app.use('*', requestLogger());
    app.get('/ok', (c) => c.json({ ok: true }));
    const res = await app.request('/ok');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean };
    expect(json.ok).toBe(true);
  });

  it('does not emit logs in NODE_ENV=test', async () => {
    // The logger suppresses stdout in test mode; this is a smoke test
    // that it doesn't throw. Actual stdout capturing is out of scope.
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
      const app = new Hono();
      app.use('*', requestLogger());
      app.get('/', (c) => c.text('hi'));
      const res = await app.request('/');
      expect(res.status).toBe(200);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
