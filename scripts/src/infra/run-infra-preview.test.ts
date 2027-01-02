import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { runInfraPreview } from './run-infra-preview';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'infra-preview-'));

  onTestFinished(() => rm(directory, { force: true, recursive: true }));

  return {
    directory,
    summaryPath: join(directory, 'summary.md'),
  };
}

test('it previews the prod stack as JSON with a refresh', async () => {
  const ctx = await setupTest();

  const recordPath = join(ctx.directory, 'record');
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: `#!/bin/sh\nshift 5\necho "$*" > '${recordPath}'\necho '{"steps": []}'`,
  });

  await runInfraPreview({
    infraPath: ctx.directory,
    summaryPath: ctx.summaryPath,
  });

  const record = await readFile(recordPath, 'utf8');

  expect(record).toBe('preview --refresh --json\n');
});

test('it passes a plan that creates and updates resources, and lists them in the step summary', async () => {
  const ctx = await setupTest();

  const plan = JSON.stringify({
    steps: [
      { op: 'create', urn: 'urn:pulumi:prod::vers-infra::axiom:index/monitor:Monitor::errors' },
      { op: 'update', urn: 'urn:pulumi:prod::vers-infra::github:index/issueLabel:IssueLabel::bug' },
    ],
  });

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);
  createStubBin(stubDirectory, 'op', { script: `#!/bin/sh\nprintf '%s\\n' '${plan}'` });

  const result = await runInfraPreview({
    infraPath: ctx.directory,
    summaryPath: ctx.summaryPath,
  });

  const summary = await readFile(ctx.summaryPath, 'utf8');

  expect(result.exitCode).toBe(0);
  expect(summary).toBe(result.output);

  expect(summary).toBe(
    [
      '## Apply plan (prod)',
      '',
      '| Op | Resource |',
      '| --- | --- |',
      '| `create` | `urn:pulumi:prod::vers-infra::axiom:index/monitor:Monitor::errors` |',
      '| `update` | `urn:pulumi:prod::vers-infra::github:index/issueLabel:IssueLabel::bug` |',
      '',
    ].join('\n'),
  );
});

test('it passes a plan that replaces a resource, and lists each of its steps', async () => {
  const ctx = await setupTest();

  const urn = 'urn:pulumi:prod::vers-infra::cloudflare:index/dnsRecord:DnsRecord::apex';

  const plan = JSON.stringify({
    steps: [
      { op: 'create-replacement', urn },
      { op: 'replace', urn },
      { op: 'delete-replaced', urn },
    ],
  });

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);
  createStubBin(stubDirectory, 'op', { script: `#!/bin/sh\nprintf '%s\\n' '${plan}'` });

  const result = await runInfraPreview({ infraPath: ctx.directory, summaryPath: ctx.summaryPath });

  expect(result).toStrictEqual({
    exitCode: 0,
    output: [
      '## Apply plan (prod)',
      '',
      '| Op | Resource |',
      '| --- | --- |',
      `| \`create-replacement\` | \`${urn}\` |`,
      `| \`replace\` | \`${urn}\` |`,
      `| \`delete-replaced\` | \`${urn}\` |`,
      '',
    ].join('\n'),
  });
});

test("it fails with the preview's errors when Pulumi refuses the plan", async () => {
  const ctx = await setupTest();

  const plan = JSON.stringify({
    steps: [],
    diagnostics: [
      { severity: 'warning', message: 'provider is slow' },
      {
        severity: 'error',
        message: 'Preview failed: resource cannot be deleted because it is protected\n',
      },
    ],
  });

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: `#!/bin/sh\nprintf '%s\\n' '${plan}'\necho 'error: preview failed' >&2\nexit 255`,
  });

  const result = await runInfraPreview({
    infraPath: ctx.directory,
    summaryPath: ctx.summaryPath,
  });

  const summary = await readFile(ctx.summaryPath, 'utf8');

  expect(result.exitCode).toBe(1);

  expect(summary).toBe(
    [
      '## Apply plan (prod)',
      '',
      '```text',
      'the preview failed (exit 255)',
      'Preview failed: resource cannot be deleted because it is protected',
      'error: preview failed',
      '```',
      '',
    ].join('\n'),
  );
});

test('it fails when the preview prints no plan', async () => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);
  createStubBin(stubDirectory, 'op', { script: "#!/bin/sh\necho 'Previewing update (prod)'" });

  const result = await runInfraPreview({
    infraPath: ctx.directory,
    summaryPath: ctx.summaryPath,
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: '## Apply plan (prod)\n\n```text\nthe preview printed no plan\n```\n',
  });
});
