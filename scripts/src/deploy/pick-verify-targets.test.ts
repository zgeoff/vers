import { expect, test } from 'bun:test';
import { pickVerifyTargets } from './pick-verify-targets';
import type { DeployTarget } from './types';

function setupTest() {
  return {
    umami: {
      app: 'vers-umami',
      configDir: 'apps/umami',
      exposure: 'public',
      trigger: { globs: ['apps/umami/**'], kind: 'paths' },
    },
    user: {
      app: 'vers-service-accounts',
      configDir: 'services/accounts',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/accounts' },
    },
    web: {
      app: 'vers-app-web',
      configDir: 'apps/web',
      exposure: 'public',
      trigger: { kind: 'turbo-affected', pkg: '@vers/web' },
    },
  } satisfies Record<string, DeployTarget>;
}

test('it keeps only the apps the run deployed', () => {
  const ctx = setupTest();

  expect(
    pickVerifyTargets([ctx.web, ctx.user, ctx.umami], ['vers-umami', 'vers-app-web']),
  ).toStrictEqual([ctx.web, ctx.umami]);
});

test('it keeps no app when the run deployed none', () => {
  const ctx = setupTest();

  expect(pickVerifyTargets([ctx.web], [])).toStrictEqual([]);
});

test('it keeps every app when no list of deployed apps exists', () => {
  const ctx = setupTest();

  expect(pickVerifyTargets([ctx.web, ctx.user], null)).toStrictEqual([ctx.web, ctx.user]);
});
