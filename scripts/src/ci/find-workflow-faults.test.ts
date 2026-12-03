import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { z } from 'zod';
import { findWorkflowFaults } from './find-workflow-faults';

type Overrides = Partial<{ ciSettings: string; mainWorkflow: string; prWorkflow: string }>;

async function setupTest() {
  const rootPath = join(import.meta.dir, '../../..');
  const packageSchema = z.object({ scripts: z.record(z.string(), z.string()) });

  const packageText: unknown = await Bun.file(join(rootPath, 'package.json')).json();

  const packageJson = packageSchema.parse(packageText);

  const ciSettings = await Bun.file(join(rootPath, '.github/ci.yml')).text();
  const mainWorkflow = await Bun.file(join(rootPath, '.github/workflows/main.yml')).text();
  const prWorkflow = await Bun.file(join(rootPath, '.github/workflows/pr.yml')).text();

  const find = (overrides: Overrides = {}) =>
    findWorkflowFaults({
      ciSettings,
      mainWorkflow,
      prWorkflow,
      packageScripts: Object.keys(packageJson.scripts),
      releaseJobs: [
        'migrate',
        'manifest',
        'preflight',
        'full-stack-e2e',
        'deploy',
        'verify',
        'infra',
      ],
      reportJobs: ['alert', 'alert-infra'],

      // the secrets that live in the repository for the tests: a release job reads none of them
      testOnlySecrets: ['DOTENV_APP_WEB_DEV', 'DOTENV_APP_WEB_E2E'],
      ...overrides,
    });

  return { ciSettings, find, mainWorkflow, prWorkflow };
}

test('it finds no fault in the repo ci.yml, pr.yml and main.yml', async () => {
  const ctx = await setupTest();

  expect(ctx.find()).toStrictEqual([]);
});

test('it finds a script in ci.yml that package.json lacks', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    ciSettings: ctx.ciSettings.replace('  - lint\n', '  - lint\n  - lint:full\n'),
  });

  expect(faults).toStrictEqual(['ci.yml lists the script lint:full, which package.json lacks']);
});

test('it finds a release job that is not in the release environment', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}migrate:[\s\S]*?\n {4}environment: )release/u,
      '$<job>production',
    ),
  });

  expect(faults).toStrictEqual(['release job migrate does not run in the release environment']);
});

test('it finds a release job that also runs outside a push', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}deploy:[\s\S]*?\n {4}if: >-\n {6}\$\{\{ !cancelled\(\) && )github\.event_name == 'push' && /u,
      '$<job>',
    ),
  });

  expect(faults).toStrictEqual([
    "release job deploy does not run only on a push: its if lacks github.event_name == 'push'",
  ]);
});

test('it finds a release job that does not need every test job', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}preflight:[\s\S]*?\n {4}needs: \[pick-tests, checks, checks-web, python, )e2e, /u,
      '$<job>',
    ),
  });

  expect(faults).toStrictEqual(['release job preflight does not need the test job e2e']);
});

test('it finds a release job that reads a repository secret that only tests read', async () => {
  const ctx = await setupTest();

  const reference = String.raw`\${{ secrets.DOTENV_APP_WEB_E2E }}`;

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}verify:[\s\S]*?\n {6}- name: Verify fleet\n)/u,
      `$<job>        env:\n          LEAK: ${reference}\n`,
    ),
  });

  expect(faults).toStrictEqual([
    'release job verify reads DOTENV_APP_WEB_E2E, a repository secret that only tests read',
  ]);
});

test('it finds a job of pr.yml that the pr job does not need', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    prWorkflow: ctx.prWorkflow.replace(
      'needs: [checks, checks-web, size, ',
      'needs: [checks, checks-web, ',
    ),
  });

  expect(faults).toStrictEqual(['the pr job of pr.yml does not need size']);
});

test('it finds a release job that main.yml lacks', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace('  verify:\n', '  verified:\n'),
  });

  expect(faults).toContain('main.yml has no release job verify');
});
