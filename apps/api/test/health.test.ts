import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { loadConfig } from '@hamdam/config';
import { createApp } from '../src/bootstrap';

describe('GET /health (integration: real Postgres + Redis)', () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => {
    app = await createApp(loadConfig());
    await app.init();
  });
  afterAll(async () => app?.close());

  it('reports db and redis up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', checks: { db: 'up', redis: 'up' } });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('returns structured 404 with requestId', async () => {
    const res = await request(app.getHttpServer()).get('/missing').set('x-request-id', 'abc-123');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: 'abc-123' });
  });
});
