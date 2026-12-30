import { expect, test } from 'bun:test';
import { sendFeatureCall } from './send-feature-call';

test('it sends the supplied app build with a feature call', async () => {
  const seen: Array<string | null> = [];

  const peer = {
    origin: 'http://features.test',
    appNumber: 7,
    token: 'synthetic',
    send: (request: Request) => {
      seen.push(request.headers.get('x-vers-app'));

      return Promise.resolve(Response.json([]));
    },
  };

  await sendFeatureCall(peer, { name: 'listOffers' });

  expect(seen).toStrictEqual(['7']);
});
