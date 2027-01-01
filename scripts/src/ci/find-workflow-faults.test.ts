import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { findWorkflowFaults } from './find-workflow-faults';

type Overrides = Partial<{
  mainWorkflow: string;
}>;

async function setupTest() {
  const rootPath = join(import.meta.dir, '../../..');

  const mainWorkflow = await Bun.file(join(rootPath, '.github/workflows/main.yml')).text();

  const find = (overrides: Overrides = {}) =>
    findWorkflowFaults({
      mainWorkflow,
      releaseJobs: [
        'migrate',
        'manifest',
        'preflight',
        'full-stack-e2e',
        'deploy',
        'engine-versions',
        'rules',
        'verify',
        'infra',
      ],
      reportJobs: ['alert', 'alert-infra'],

      // the secrets that live in the repository for the tests: a release job reads none of them
      testOnlySecrets: ['DOTENV_APP_WEB_DEV', 'DOTENV_APP_WEB_E2E'],
      databaseJobs: ['migrate', 'engine-versions'],
      ...overrides,
    });

  return { find, mainWorkflow };
}

test('it finds no fault in the repo main.yml', async () => {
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

test('it finds a release job that does not need every test job', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}preflight:\n[\s\S]*?\n {4}needs:[^\]]*?)\be2e,/u,
      '$<job>',
    ),
  });

  expect(faults).toStrictEqual(['release job preflight does not need e2e']);
});

test('it finds a release job that a failed job two steps earlier does not stop', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}rules:\n[\s\S]*?\n {4}needs:[^\]]*?)\bmigrate,/u,
      '$<job>',
    ),
  });

  expect(faults).toStrictEqual(['release job rules does not need migrate']);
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

test('it finds a release job of the new game that reads the database', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      /(?<job> {2}deploy:\n[\s\S]*?\n {10})(?=IMAGE_REFS: )/u,
      `$<job>DATABASE_URL: \${{ secrets.DATABASE_URL }}\n          `,
    ),
  });

  expect(faults).toStrictEqual([
    "release job deploy reads DATABASE_URL, which only the original game's jobs read",
  ]);
});

test('it finds the database in the variables that every job gets', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace(
      '\njobs:\n',
      `\nenv:\n  DATABASE_URL: \${{ secrets.DATABASE_URL }}\n\njobs:\n`,
    ),
  });

  expect(faults).toContain(
    "release job deploy reads DATABASE_URL, which only the original game's jobs read",
  );
});

test('it finds a release job that main.yml lacks', async () => {
  const ctx = await setupTest();

  const faults = ctx.find({
    mainWorkflow: ctx.mainWorkflow.replace('  verify:\n', '  verified:\n'),
  });

  expect(faults).toContain('main.yml has no release job verify');
});
