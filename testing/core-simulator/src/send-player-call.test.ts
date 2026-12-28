import { expect, onTestFinished, test } from 'bun:test';
import { sendPlayerCall } from './send-player-call';

test('it forwards the supplied app build on each player request', async () => {
  const seen: Array<string | null> = [];

  const listener = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      seen.push(request.headers.get('x-vers-app'));

      return Response.json([]);
    },
  });

  onTestFinished(() => listener.stop(true));

  for (const version of [1, 7]) {
    await sendPlayerCall(
      { origin: listener.url.origin, appNumber: version, token: 'synthetic' },
      'listAvatars',
      [],
    );
  }

  expect(seen).toStrictEqual(['1', '7']);
});
