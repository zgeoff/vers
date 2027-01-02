import { expect, test } from 'bun:test';
import { readNewestPage } from './read-newest-page';

test('it reads the page from an address that no saved copy answers', async () => {
  const asked: Array<string> = [];

  const page = await readNewestPage((path) => {
    asked.push(path);

    return Promise.resolve(new Response('<html></html>'));
  }, 1000);

  expect([page, asked]).toStrictEqual(['<html></html>', ['/play?newest']]);
});

test.each([
  ['the site fails', () => Promise.resolve(new Response('down', { status: 503 }))],
  ['there is no connection', () => Promise.reject(new TypeError('refused'))],
])('it reads no page when %s', async (_why, send) => {
  const page = await readNewestPage(send, 1000);

  expect(page).toBeNull();
});
