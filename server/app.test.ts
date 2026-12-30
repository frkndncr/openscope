// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { app } from './app.ts';

let base = '';
beforeAll(async () => {
  await new Promise<void>((done) => app.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
afterAll(() => { app.close(); });

it('serves the API with security headers', async () => {
  const res = await fetch(`${base}/api/status`);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  expect(await res.json()).toBeInstanceOf(Array);
});

it.each([
  ['/api/cameras/unknown/image', 404],
  ['/api/cameras/https%3A%2F%2Fexample.com/image', 404],
  ['/..%2fpackage.json', 404],
  ['/api/toString', 404],
  ['/%E0%A4%A', 400],
])('%s returns %i', async (path, status) => {
  expect((await fetch(base + path)).status).toBe(status);
});

it('answers news queries and ignores bad parameters', async () => {
  const res = await fetch(`${base}/api/news?country=<x>&category=nope&hours=-5&limit=9999&sort=zzz`);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ total: expect.any(Number), stories: expect.any(Array) });
});

it('exposes config and guards the recon and flight routes', async () => {
  expect(await (await fetch(`${base}/api/config`)).json()).toMatchObject({ shodan: false });
  expect((await fetch(`${base}/api/shodan/host?q=1.1.1.1`)).status).toBe(503);
  expect((await fetch(`${base}/api/shodan/exposure?country=TR`)).status).toBe(503);
  expect((await fetch(`${base}/api/flights`)).status).toBe(400);
  expect((await fetch(`${base}/api/flights?west=200&south=0&east=1&north=1`)).status).toBe(400);
});

it('rejects writes', async () => {
  expect((await fetch(`${base}/api/news`, { method: 'POST' })).status).toBe(405);
});
