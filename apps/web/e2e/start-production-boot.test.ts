import { z } from 'zod';
import { expect, test } from '../src/test-utils/test';

test('it serves the production build health check and anonymous home page', async ({ request }) => {
  const health = await request.get('/health');

  expect(health.status()).toBe(200);

  const body: unknown = await health.json();

  // The artifact and full-stack jobs each boot web within their 20-minute timeout.
  const now = Date.now();

  z.object({
    startedAtMs: z
      .int()
      .min(now - 20 * 60_000)
      .max(now),
  }).parse(body);

  // The local artifact and the stack both run without a deploy stamp.
  expect(body).toStrictEqual({
    ok: true,
    commit: null,
    service: 'web',
    release: 'local',
    startedAtMs: expect.any(Number),
  });

  const root = await request.get('/');

  expect(root.status()).toBe(200);
  expect(root.headers()['content-type']).toContain('text/html');
});

test('it serves no mock live-run seeding route from the production app server', async ({
  codeSource,
  request,
}) => {
  test.skip(codeSource === 'stack', 'the stack runs no activity service to answer the proxy');

  const direct = await request.post('/test/live-run?email=e2e-device-reload%40qa.versidle.com');

  expect(direct.status()).toBe(404);

  const proxied = await request.post(
    '/api/rpc/activity/test/live-run?email=e2e-device-reload%40qa.versidle.com',
  );

  expect(proxied.status()).toBe(404);
});

test('it serves the favicon and the robots policy as static files', async ({ request }) => {
  const icon = await request.get('/favicon.ico');

  expect(icon.status()).toBe(200);
  expect(icon.headers()['content-type']).toContain('image/');

  const svgIcon = await request.get('/favicon.svg');

  expect(svgIcon.status()).toBe(200);
  expect(svgIcon.headers()['content-type']).toContain('image/svg+xml');

  const robots = await request.get('/robots.txt');

  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');

  const robotsText = await robots.text();

  const directives = robotsText.split(/\r?\n/u);

  expect(directives).toStrictEqual(
    expect.arrayContaining([
      'User-agent: *',
      'Disallow: /api/',
      'Disallow: /health',
      'Disallow: /login/force-logout',
      'Disallow: /onboarding',
      'Disallow: /verify-otp',
      'Disallow: /reset-password',
      'Disallow: /account',
      'Disallow: /play',
    ]),
  );

  expect(directives).not.toContain('Disallow: /');
});

test('it leads each address of the original game into the game', async ({ request }) => {
  const paths = [
    '/activity',
    '/avatar',
    '/avatars',
    '/avatars/create',
    '/codex',
    '/explore',
    '/explore/current',
    '/explore/node/0_0',
    '/market',
    '/respite',
    '/settings',
    '/stash',
  ];

  const opened = await Promise.all(
    paths.map(async (path) => {
      const response = await request.get(path);
      const page = await response.text();

      return {
        path: new URL(response.url()).pathname,
        status: response.status(),
        isGame: page.includes('Loading your game…'),
      };
    }),
  );

  expect(opened).toStrictEqual(
    paths.map((path) => ({ path: `/play${path}`, status: 200, isGame: true })),
  );
});
