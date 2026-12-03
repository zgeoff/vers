import { expect, test } from 'bun:test';
import { applyImageBuilds } from './apply-image-builds';
import type { DeployTarget } from './types';

function setupTest() {
  const targets = ['a', 'b', 'c', 'd', 'e'].map((app): DeployTarget => ({
    app,
    configDir: `services/${app}`,
    dockerfile: 'services/Dockerfile',
    exposure: 'flycast',
    trigger: { kind: 'turbo-affected', pkg: `@vers/${app}` },
  }));

  const withoutDockerfile: DeployTarget = {
    app: 'umami',
    configDir: 'apps/umami',
    exposure: 'public',
    trigger: { kind: 'paths', globs: ['apps/umami/**'] },
  };

  return { targets, withoutDockerfile };
}

test('it builds every target with a dockerfile and skips one without', async () => {
  const ctx = setupTest();
  const built: Array<string> = [];

  const refs = await applyImageBuilds({
    concurrency: 2,
    run: (target) => {
      built.push(target.app);

      return Promise.resolve(`registry.fly.io/${target.app}:deployment-a1b2c3d`);
    },
    targets: [...ctx.targets.slice(0, 2), ctx.withoutDockerfile],
  });

  expect({ built: built.toSorted(), refs }).toStrictEqual({
    built: ['a', 'b'],
    refs: ['registry.fly.io/a:deployment-a1b2c3d', 'registry.fly.io/b:deployment-a1b2c3d'],
  });
});

test('it runs as many builds at once as its concurrency allows, and no more', async () => {
  const ctx = setupTest();
  let running = 0;
  let peak = 0;

  await applyImageBuilds({
    concurrency: 2,
    run: async (target) => {
      running += 1;
      peak = Math.max(peak, running);

      await Promise.resolve();
      await Promise.resolve();

      running -= 1;

      return target.app;
    },
    targets: ctx.targets,
  });

  expect(peak).toBe(2);
});

test('it finishes the other builds and then fails when one build fails', async () => {
  const ctx = setupTest();
  const built: Array<string> = [];

  const outcome = await applyImageBuilds({
    concurrency: 1,
    run: (target) => {
      if (target.app === 'a') {
        return Promise.reject(new Error('the push stalled'));
      }

      built.push(target.app);

      return Promise.resolve(target.app);
    },
    targets: ctx.targets.slice(0, 2),
  }).catch((error: unknown) => error);

  const failures = outcome instanceof AggregateError ? outcome.errors.length : 0;

  expect({ built, failures }).toStrictEqual({ built: ['b'], failures: 1 });
});
