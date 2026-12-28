import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

async function setupTest(name: string) {
  const path = resolve(import.meta.dir, '../../../.github/workflows', `${name}.yml`);

  const source = await readFile(path, 'utf8');

  return Bun.YAML.parse(source);
}

test.each(['main', 'pr'])('it calls the shared checks on %s', async (name) => {
  const ctx = await setupTest(name);

  expect(ctx).toMatchObject({
    jobs: { 'checks-web': { uses: './.github/workflows/checks-web.yml' } },
  });
});

test('it gates compiled replay and each provisioned engine without path filters', async () => {
  const ctx = await setupTest('checks-web');

  const env = expect.objectContaining({ RULES_BROWSER_HOME: '/tmp/rules-home' });

  expect(ctx).toMatchObject({
    jobs: {
      'checks-web': {
        steps: expect.arrayContaining([
          expect.objectContaining({ run: 'bun run rules:check compiled bare service' }),
        ]),
      },
      'replay-deadlines': {
        if: "github.event_name == 'schedule' || (github.event_name == 'push' && github.ref == 'refs/heads/main')",
        steps: expect.arrayContaining([
          expect.objectContaining({ run: 'bun run rules:check service-deadlines' }),
        ]),
      },
      'rules-runtimes': {
        container:
          'mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5',
        steps: expect.arrayContaining([
          expect.objectContaining({
            env,
            run: 'bun run rules:check chromium firefox webkit hermes-013',
          }),
        ]),
      },
    },
  });

  expect(ctx).not.toHaveProperty('jobs.rules-runtimes.if');
  expect(ctx).not.toHaveProperty('jobs.replay-deadlines.continue-on-error');
  expect(ctx).not.toHaveProperty('jobs.rules-runtimes.continue-on-error');
});
