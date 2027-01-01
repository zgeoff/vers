import { expect, onTestFinished, test } from 'bun:test';
import { serve } from './serve';

function setupTest() {
  const calls: Array<string> = [];

  const server = serve({
    seed: 7,
    parse: (step: unknown) => {
      if (step !== 'open-tab') {
        throw new Error('unknown step');
      }

      return step;
    },
    run: (step) => {
      calls.push(step);

      return Promise.resolve({ kind: 'refused', reason: 'no-time-left' });
    },
    read: () => Promise.resolve({ atMs: 0 }),
    write: () => Promise.resolve({ broke: null }),
    blast: (input) => Promise.resolve({ blasted: input }),
  });

  onTestFinished(() => server.stop(true));

  return { calls, url: `http://127.0.0.1:${server.port}` };
}

test.each([
  ['content', 19],
  ['rules', 20],
] as const)('it refuses unavailable %s updates without recording a step', async (part, step) => {
  const ctx = setupTest();

  const response = await fetch(`${ctx.url}/steps`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'ship-update', part }),
  });

  expect(response.status).toBe(409);

  const reason: unknown = await response.json();

  expect(reason).toStrictEqual({ kind: 'unavailable', part, step });

  const history = await fetch(`${ctx.url}/steps`);
  const saved: unknown = await history.json();

  expect(saved).toStrictEqual({ kind: 'online', seed: 7, steps: [] });
  expect(ctx.calls).toStrictEqual([]);
});

test('it retains a refused step between two loopback requests', async () => {
  const ctx = setupTest();

  const response = await fetch(`${ctx.url}/steps`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify('open-tab'),
  });

  const answer: unknown = await response.json();
  const history = await fetch(`${ctx.url}/steps`);
  const saved: unknown = await history.json();

  expect(answer).toStrictEqual({ steps: 1, answer: { kind: 'refused', reason: 'no-time-left' } });
  expect(saved).toStrictEqual({ kind: 'online', seed: 7, steps: ['open-tab'] });
});

test('it rejects a browser origin before running the step', async () => {
  const ctx = setupTest();

  const response = await fetch(`${ctx.url}/steps`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://example.invalid' },
    body: JSON.stringify('open-tab'),
  });

  expect(response.status).toBe(403);
  expect(ctx.calls).toStrictEqual([]);
});

test('it runs a blast beside its own world, which keeps its steps', async () => {
  const ctx = setupTest();

  const response = await fetch(`${ctx.url}/blast`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ runs: 3, seed: 9 }),
  });

  const answer: unknown = await response.json();
  const history = await fetch(`${ctx.url}/steps`);
  const saved: unknown = await history.json();

  expect(answer).toStrictEqual({ blasted: { seed: 9, limit: { runs: 3 } } });
  expect(saved).toStrictEqual({ kind: 'online', seed: 7, steps: [] });
});

test.each([{}, { runs: 3, minutes: 1 }])('it refuses a blast of %o', async (input) => {
  const ctx = setupTest();

  const response = await fetch(`${ctx.url}/blast`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });

  expect(response.status).toBe(400);
});

test('it rejects a traversal in a saved file name', async () => {
  const ctx = setupTest();

  const response = await fetch(`${ctx.url}/saved`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: '../outside' }),
  });

  expect(response.status).toBe(400);
});
