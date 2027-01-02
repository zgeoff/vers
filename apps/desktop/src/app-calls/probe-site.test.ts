import { expect, test } from 'bun:test';
import { probeSite } from './probe-site';

test.each([200, 302, 503])('it says that the site answers with %i', async (status) => {
  const isReached = await probeSite({
    site: 'https://vers.test',
    send: () => Promise.resolve(new Response(null, { status })),
  });

  expect(isReached).toBeTrue();
});

test('it says that there is no connection', async () => {
  const isReached = await probeSite({
    site: 'https://vers.test',
    send: () => Promise.reject(new TypeError('refused')),
  });

  expect(isReached).toBeFalse();
});
