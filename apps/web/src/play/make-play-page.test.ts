import { expect, test } from 'bun:test';
import { makePlayPage } from './make-play-page';

function setupTest() {
  const files = new Map([
    ['/play/play.html', '<html>'],
    ['/play/assets/start-play.js', 'play()'],
  ]);

  const page = makePlayPage({
    sentryOrigin: 'https://errors.test',
    serveFile: (request, next) => {
      const file = files.get(new URL(request.url).pathname);

      return file === undefined ? next() : Promise.resolve(new Response(file));
    },
  });

  return {
    open: (path: string) =>
      page(new Request(`https://example.test${path}`), () =>
        Promise.resolve(new Response('the rest of the site')),
      ),
  };
}

test.each(['/play', '/play/explore', '/play/avatars/create'])(
  'it answers %s with the one page',
  async (path) => {
    const ctx = setupTest();

    const response = await ctx.open(path);

    await expect(response.text()).resolves.toBe('<html>');
  },
);

test.each(['/', '/player', '/avatars'])('it leaves %s to the rest of the site', async (path) => {
  const ctx = setupTest();

  const response = await ctx.open(path);

  await expect(response.text()).resolves.toBe('the rest of the site');
});

test('it lets the page run its own scripts alone', async () => {
  const ctx = setupTest();

  const response = await ctx.open('/play');

  expect(response.headers.get('content-security-policy')).toBe(
    "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://errors.test; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  );
});

test('it lets a worker run WebAssembly and import a checked rules file', async () => {
  const ctx = setupTest();

  const response = await ctx.open('/play/assets/start-play.js');

  expect(response.headers.get('content-security-policy')).toBe(
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://errors.test; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  );
});

test('it asks the browser to check the page on each visit', async () => {
  const ctx = setupTest();

  const response = await ctx.open('/play');

  expect(response.headers.get('cache-control')).toBe('no-cache');
});

test('it refuses a file that the build lacks, and never gives the page in its place', async () => {
  const ctx = setupTest();

  const response = await ctx.open('/play/assets/gone.js');

  expect(response.status).toBe(404);
});

test('it sends the secure headers of every other page', async () => {
  const ctx = setupTest();

  const response = await ctx.open('/play');

  expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
});
