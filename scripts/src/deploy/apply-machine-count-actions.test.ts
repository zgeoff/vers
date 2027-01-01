import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { applyMachineCountActions } from './apply-machine-count-actions';

test('it waits for a machine to start, and for an extra one to stop before it destroys it', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  const flyctlPath = createStubBin(stubDirectory, 'flyctl', {
    script: `#!/bin/sh\necho "$*" >> "$(dirname "$0")/calls"`,
  }).path;

  await applyMachineCountActions('vers-umami', [
    { kind: 'start', machineID: '3d8d9e1f2a7b68' },
    { kind: 'stop', machineID: '6837e7ef5256e8' },
    { kind: 'destroy', machineID: '6837e7ef5256e8' },
  ]);

  const calls = await readFile(join(dirname(flyctlPath), 'calls'), 'utf8');

  expect(calls.trimEnd().split('\n')).toStrictEqual([
    'machine start 3d8d9e1f2a7b68 -a vers-umami --wait',
    'machine stop 6837e7ef5256e8 -a vers-umami --wait-timeout 30s',
    'machine destroy --force 6837e7ef5256e8 -a vers-umami',
  ]);
});
