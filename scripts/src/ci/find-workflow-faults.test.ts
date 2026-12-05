import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { findWorkflowFaults } from './find-workflow-faults';

type Overrides = Partial<{
  infraDriftWorkflow: string;
  mainWorkflow: string;
}>;

async function setupTest() {
  const rootPath = join(import.meta.dir, '../../..');

  const mainWorkflow = await Bun.file(join(rootPath, '.github/workflows/main.yml')).text();

  const infraDriftWorkflow = await Bun.file(
    join(rootPath, '.github/workflows/infra-drift.yml'),
  ).text();

  const find = (overrides: Overrides = {}) =>
    findWorkflowFaults({
      gateJob: 'full-stack-e2e',
      infraDriftWorkflow,
      mainWorkflow,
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

  return { find, infraDriftWorkflow, mainWorkflow };
}

test('it finds no fault in the repo main.yml and infra-drift.yml', async () => {
  const ctx = await setupTest();

  expect(ctx.find()).toStrictEqual([]);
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

test('it finds a release job that changes production without waiting for the full-stack gate', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}migrate:[\s\S]*?\n {4}needs: \[pick-tests, checks, checks-web, python, e2e, images, images-check), full-stack-e2e\]/u,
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
      /(?<job> {2}verify:[\s\S]*?\n {6}- name: Verify deployed apps\n {8}uses: .*\n {8}env:\n)/u,
      `$<job>          LEAK: ${reference}\n`,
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
      /(?<job> {2}verify:[\s\S]*?\n {6}- name: Verify deployed apps\n {8}uses: .*\n {8}env:\n)/u,
      `$<job>          LEAK: \${{ ${reference} }}\n`,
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
      /(?<job> {2}verify:[\s\S]*?\n {6}- name: Verify deployed apps\n {8}uses: .*\n {8}env:\n)/u,
      `$<job>          LEAK: \${{ toJSON(secrets) }}\n`,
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

test('it finds a release job that main.yml lacks', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace('  verify:\n', '  verified:\n'),
  });

  expect(faults).toContain('main.yml has no release job verify');
});
