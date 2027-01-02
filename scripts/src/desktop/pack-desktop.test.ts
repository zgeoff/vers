import { expect, test } from 'bun:test';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { packDesktop } from './pack-desktop';

test('it packs an app that runs from where it is unpacked', async () => {
  const folder = createTempDir('vers-pack').path;
  const window = join(folder, 'built-window');
  const program = join(folder, 'built-program');
  const unpacked = join(folder, 'unpacked');

  writeFileSync(window, 'the window');
  writeFileSync(program, 'the program');

  await chmod(window, 0o755);

  const archive = await packDesktop({ window, program, build: 12, folder });

  await mkdir(unpacked);
  await $`tar -xf ${archive} -C ${unpacked}`;

  const app = join(unpacked, 'vers');

  expect({
    files: readdirSync(app).toSorted(),
    build: readFileSync(join(app, 'build.txt'), 'utf8'),

    // the last nine bits are the rights
    rights: statSync(join(app, 'vers-desktop')).mode % 0o1000,
  }).toStrictEqual({
    files: ['build.txt', 'vers-desktop', 'vers-program'],
    build: '12',
    rights: 0o755,
  });
});
