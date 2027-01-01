import { expect, test } from 'bun:test';
import { redirectToPlay } from './redirect-to-play';

test('it sends an address of the original game to the same screen under /play', async () => {
  const response = await redirectToPlay(
    new Request('https://example.test/explore/node/0_0?from=mail'),
    () => Promise.resolve(new Response('unreachable')),
  );

  expect({ status: response.status, location: response.headers.get('location') }).toStrictEqual({
    status: 302,
    location: '/play/explore/node/0_0?from=mail',
  });
});

test('it leaves every other address to the rest of the site', async () => {
  const response = await redirectToPlay(new Request('https://example.test/login'), () =>
    Promise.resolve(new Response('login page')),
  );

  await expect(response.text()).resolves.toBe('login page');
});
