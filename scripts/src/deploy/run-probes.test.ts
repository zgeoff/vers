import { expect, onTestFinished, test } from 'bun:test';
import { runProbes } from './run-probes';

test('it posts to a URL whose probe asks for a POST', async () => {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => new Response(null, { status: request.method === 'POST' ? 401 : 404 }),
  });

  onTestFinished(() => server.stop(true));

  const url = server.url.href;

  const findings = await runProbes([{ expectStatus: 401, kind: 'http', method: 'POST', url }]);

  expect(findings).toStrictEqual([]);
});
