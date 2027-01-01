import { expect, test } from 'bun:test';
import { collectImageChildren } from './collect-image-children';

test('it runs a service from its image, with its file folder and no key in the command', () => {
  const children = collectImageChildren(
    [
      {
        name: 'game',
        command: ['bun', 'main.ts'],
        env: { FILE: '/tmp/quarry/game.db', SIGNING_KEY: 'a-private-key' },
        healthURL: 'http://127.0.0.1:4203/health',
      },
    ],
    {
      dataDirectory: '/tmp/quarry',
      environment: { IMAGE_VERS_SERVICE_GAME: 'registry.test/game@sha256:abc' },
      user: '1000:1000',
    },
  );

  expect(children).toStrictEqual([
    {
      name: 'game',
      command: [
        'docker',
        'run',
        '--rm',
        '--init',
        '--network',
        'host',
        '--user',
        '1000:1000',
        '--volume',
        '/tmp/quarry:/tmp/quarry',
        '--env',
        'FILE',
        '--env',
        'SIGNING_KEY',
        'registry.test/game@sha256:abc',
        'server',
      ],
      env: { FILE: '/tmp/quarry/game.db', SIGNING_KEY: 'a-private-key' },
      healthURL: 'http://127.0.0.1:4203/health',
    },
  ]);
});

test('it starts a stand-in for an outside system as it was', () => {
  const stub = {
    name: 'resend-stub',
    command: ['bun', 'serve-resend-stub.ts'],
    env: { RESEND_STUB_PORT: '4101' },
    healthURL: 'http://127.0.0.1:4101/health',
  };

  const children = collectImageChildren([stub], {
    dataDirectory: '/tmp/quarry',
    environment: {},
    user: '1000:1000',
  });

  expect(children).toStrictEqual([stub]);
});

test('it refuses to start a service with no image, and names the variable to set', () => {
  const web = {
    name: 'web',
    command: ['node', 'server.mjs'],
    env: {},
    healthURL: 'http://127.0.0.1:4100/health',
  };

  expect(() =>
    collectImageChildren([web], {
      dataDirectory: '/tmp/quarry',
      environment: {},
      user: '1000:1000',
    }),
  ).toThrowWithMessage(Error, /IMAGE_VERS_APP_WEB/u);
});
