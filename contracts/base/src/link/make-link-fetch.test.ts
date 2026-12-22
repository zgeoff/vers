import { expect, test } from 'bun:test';
import { makeLinkFetch } from './make-link-fetch';

test('it asks the transport to leave a redirect unfollowed, whatever the caller set', async () => {
  const redirects: Array<string | undefined> = [];

  const sendRequest = makeLinkFetch((_url, init) => {
    redirects.push(init.redirect);

    return Promise.resolve(new Response(null, { status: 204 }));
  });

  await sendRequest('http://link.test/rpc/ping', { redirect: 'follow' }, { context: {} }, ['ping']);

  expect(redirects).toStrictEqual(['manual']);
});
