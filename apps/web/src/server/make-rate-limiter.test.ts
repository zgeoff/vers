import { expect, test } from 'bun:test';
import { makeRateLimiter } from './make-rate-limiter';

test('it allows requests under the default budget', async () => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1 });

  const request = new Request('https://example.test/nexus', {
    headers: { 'fly-client-ip': '203.0.113.1' },
  });

  const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

  expect(response.status).toBe(200);
});

test('it rejects a strict-route mutation once the strict budget is exhausted', async () => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1 });
  const ip = '203.0.113.2';

  for (let index = 0; index < 10; index += 1) {
    const request = new Request('https://example.test/login', {
      headers: { 'fly-client-ip': ip },
      method: 'POST',
    });

    await rateLimit(request, () => Promise.resolve(new Response('ok')));
  }

  const request = new Request('https://example.test/login', {
    headers: { 'fly-client-ip': ip },
    method: 'POST',
  });

  const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

  expect(response.status).toBe(429);
});

test.each([
  { method: 'POST', path: '/api/qa/createQAAccount' },
  { method: 'GET', path: '/api/qa/createQAAccount' },
  { method: 'POST', path: '/api/qa' },
])('it takes 100 calls of $method to $path a minute, and rejects the next one', async (row) => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1 });
  const ip = '203.0.113.9';
  const statuses: Array<number> = [];

  for (let index = 0; index < 101; index += 1) {
    const request = new Request(`https://example.test${row.path}`, {
      headers: { 'fly-client-ip': ip },
      method: row.method,
    });

    const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

    statuses.push(response.status);
  }

  expect(statuses).toStrictEqual([...Array.from({ length: 100 }, () => 200), 429]);
});

test('it applies the strong (not strict) budget to a GET against a strict route', async () => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1 });
  const ip = '203.0.113.3';

  for (let index = 0; index < 10; index += 1) {
    const request = new Request('https://example.test/login', {
      headers: { 'fly-client-ip': ip },
    });

    const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

    expect(response.status).toBe(200);
  }
});

test('it tracks each client IP independently', async () => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1 });

  for (let index = 0; index < 10; index += 1) {
    const request = new Request('https://example.test/login', {
      headers: { 'fly-client-ip': '203.0.113.4' },
      method: 'POST',
    });

    await rateLimit(request, () => Promise.resolve(new Response('ok')));
  }

  const otherClientRequest = new Request('https://example.test/login', {
    headers: { 'fly-client-ip': '203.0.113.5' },
    method: 'POST',
  });

  const response = await rateLimit(otherClientRequest, () => Promise.resolve(new Response('ok')));

  expect(response.status).toBe(200);
});

test('it tells a rejected call how many seconds remain until its window resets', async () => {
  let nowMs = 1_700_000_000_000;
  const rateLimit = makeRateLimiter({ clock: { now: () => nowMs }, maxMultiple: 1 });

  for (let index = 0; index < 60; index += 1) {
    const request = new Request('https://example.test/api/accounts/readToken', {
      headers: { 'fly-client-ip': '203.0.113.8' },
      method: 'POST',
    });

    const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

    expect(response.status).toBe(200);
  }

  nowMs += 20_500;

  const request = new Request('https://example.test/api/accounts/readToken', {
    headers: { 'fly-client-ip': '203.0.113.8' },
    method: 'POST',
  });

  const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('40');
});

test('it admits a call again once its window has reset', async () => {
  let nowMs = 1_700_000_000_000;
  const rateLimit = makeRateLimiter({ clock: { now: () => nowMs }, maxMultiple: 1 });

  for (let index = 0; index < 61; index += 1) {
    const request = new Request('https://example.test/api/accounts/readToken', {
      headers: { 'fly-client-ip': '203.0.113.9' },
      method: 'POST',
    });

    await rateLimit(request, () => Promise.resolve(new Response('ok')));
  }

  nowMs += 60_000;

  const request = new Request('https://example.test/api/accounts/readToken', {
    headers: { 'fly-client-ip': '203.0.113.9' },
    method: 'POST',
  });

  const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

  expect(response.status).toBe(200);
});

test('it holds every path to the strict budget when given the strict tier', async () => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1, tier: 'strict' });
  const statuses: Array<number> = [];

  for (let index = 0; index < 11; index += 1) {
    const request = new Request(`https://example.test/_serverFn/form-${index}`, {
      headers: { 'fly-client-ip': '203.0.113.16' },
      method: 'POST',
    });

    const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

    statuses.push(response.status);
  }

  expect(statuses).toStrictEqual([...Array.from({ length: 10 }, () => 200), 429]);
});

test.each([
  { path: '/api/accounts/readToken', limit: 60 },
  { path: '/api/accounts/signYes', limit: 60 },
  { path: '/api/accounts/swapAppCode', limit: 10 },
])('it admits $limit calls a minute to $path from one address', async (row) => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1 });
  const statuses: Array<number> = [];

  for (let index = 0; index <= row.limit; index += 1) {
    const request = new Request(`https://example.test${row.path}`, {
      headers: { 'fly-client-ip': '203.0.113.17' },
      method: 'POST',
    });

    const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

    statuses.push(response.status);
  }

  expect(statuses).toStrictEqual([...Array.from({ length: row.limit }, () => 200), 429]);
});

test('it admits a busy player who makes 300 server function calls in a minute', async () => {
  const rateLimit = makeRateLimiter({ maxMultiple: 1 });
  const statuses: Array<number> = [];

  for (let index = 0; index < 300; index += 1) {
    const request = new Request('https://example.test/_serverFn/avatar-select', {
      headers: { 'fly-client-ip': '203.0.113.15' },
      method: 'POST',
    });

    const response = await rateLimit(request, () => Promise.resolve(new Response('ok')));

    statuses.push(response.status);
  }

  expect(statuses).toSatisfyAll((status) => status === 200);
});
