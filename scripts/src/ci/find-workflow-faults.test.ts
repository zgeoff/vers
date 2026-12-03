import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { z } from 'zod';
import { findWorkflowFaults } from './find-workflow-faults';

type Overrides = Partial<{
  ciSettings: string;
  infraDriftWorkflow: string;
  mainWorkflow: string;
  prWorkflow: string;
}>;

async function setupTest() {
  const rootPath = join(import.meta.dir, '../../..');
  const packageSchema = z.object({ scripts: z.record(z.string(), z.string()) });

  const packageText: unknown = await Bun.file(join(rootPath, 'package.json')).json();

  const packageJson = packageSchema.parse(packageText);

  const ciSettings = await Bun.file(join(rootPath, '.github/ci.yml')).text();
  const mainWorkflow = await Bun.file(join(rootPath, '.github/workflows/main.yml')).text();
  const prWorkflow = await Bun.file(join(rootPath, '.github/workflows/pr.yml')).text();

  const infraDriftWorkflow = await Bun.file(
    join(rootPath, '.github/workflows/infra-drift.yml'),
  ).text();

  const find = (overrides: Overrides = {}) =>
    findWorkflowFaults({
      ciSettings,
      gateJob: 'full-stack-e2e',
      infraDriftWorkflow,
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

  return { ciSettings, find, infraDriftWorkflow, mainWorkflow, prWorkflow };
}

test('it finds no fault in the repo ci.yml, pr.yml, main.yml and infra-drift.yml', async () => {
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

test('it finds a release job that drops the push condition', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}deploy:[\s\S]*?\n {4}if: >-\n {6}\$\{\{ !cancelled\(\) && )github\.event_name == 'push' && /u,
      '$<job>',
    ),
  });

  expect(faults).toStrictEqual([
    'release job deploy runs on a schedule event: its if must admit a push only',
    'release job deploy runs on a workflow_dispatch event: its if must admit a push only',
    'release job deploy runs on a pull_request event: its if must admit a push only',
  ]);
});

test('it finds a release job whose push condition also admits a dispatch', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}deploy:[\s\S]*?\n {4}if: >-\n {6}\$\{\{ !cancelled\(\) && )github\.event_name == 'push'/u,
      "$<job>(github.event_name == 'push' || github.event_name == 'workflow_dispatch')",
    ),
  });

  expect(faults).toStrictEqual([
    'release job deploy runs on a workflow_dispatch event: its if must admit a push only',
  ]);
});

test('it finds a release job that runs after a need failed', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}verify:[\s\S]*?\n {4}if: >-\n {6}\$\{\{ !cancelled\(\) && github\.event_name == 'push' && )!contains\(needs\.\*\.result, 'failure'\) &&\n {6}/u,
      '$<job>',
    ),
  });

  expect(faults).toContain('release job verify runs after its need pick-tests ended as failure');
});

test('it finds a release job that changes production without waiting for the full-stack gate', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}migrate:[\s\S]*?\n {4}needs: \[pick-tests, checks, checks-web, python, e2e, images), full-stack-e2e\]/u,
      '$<job>]',
    ),
  });

  expect(faults).toStrictEqual([
    'release job migrate does not wait for full-stack-e2e, so it can change production first',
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

  expect(faults).toStrictEqual(['release job preflight does not need e2e']);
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

test.each([
  ['a bracketed name', "secrets['DOTENV_APP_WEB_DEV']"],
  ['a name in another case', 'secrets.dotenv_app_web_dev'],
])('it finds a release job that reads a test-only secret through %s', async (_name, reference) => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}verify:[\s\S]*?\n {6}- name: Verify fleet\n)/u,
      `$<job>        env:\n          LEAK: \${{ ${reference} }}\n`,
    ),
  });

  expect(faults).toStrictEqual([
    'release job verify reads DOTENV_APP_WEB_DEV, a repository secret that only tests read',
  ]);
});

test('it finds a release job that reads every secret through toJSON', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}verify:[\s\S]*?\n {6}- name: Verify fleet\n)/u,
      `$<job>        env:\n          LEAK: \${{ toJSON(secrets) }}\n`,
    ),
  });

  expect(faults).toStrictEqual([
    'release job verify reads secrets by a computed name or passes them all on',
  ]);
});

test('it finds a job that reads a production secret outside an environment', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    infraDriftWorkflow: ctx.infraDriftWorkflow.replace(/ {4}environment: .*\n/u, ''),
  });

  expect(faults).toStrictEqual([
    'infra-drift.yml job preview reads OP_PREVIEW_SERVICE_ACCOUNT_TOKEN outside an environment',
  ]);
});

test('it finds a preview that reads the production token by its production name', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    infraDriftWorkflow: ctx.infraDriftWorkflow.replaceAll(
      'OP_PREVIEW_SERVICE_ACCOUNT_TOKEN',
      'OP_SERVICE_ACCOUNT_TOKEN',
    ),
  });

  expect(faults).toStrictEqual([
    'infra-drift.yml job preview reads OP_SERVICE_ACCOUNT_TOKEN, a production secret, outside the release environment',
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
