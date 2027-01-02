import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readExamples } from './read-examples';

async function setupTest() {
  const modules = await mkdtemp(join(tmpdir(), 'vers-modules-'));

  onTestFinished(() => rm(modules, { recursive: true }));

  return { modules };
}

test("it reads each feature's examples, and passes an effect's by", async () => {
  const ctx = await setupTest();

  await Bun.write(
    join(ctx.modules, 'stall/src/examples.ts'),
    `export const examples = [{ name: 'swap', steps: [
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'pass-time', ms: 60_000 },
      { kind: 'call', feature: 'stall', name: 'swap', sent: { itemID: 'drop-0' } },
    ] }];`,
  );

  await Bun.write(
    join(ctx.modules, 'effect-chill/src/examples.ts'),
    'export const examples = () => [];',
  );

  const examples = await readExamples(ctx.modules);

  expect(examples).toStrictEqual([
    {
      name: 'swap',
      steps: [
        { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
        { kind: 'pass-time', ms: 60_000 },
        { kind: 'call', feature: 'stall', name: 'swap', sent: { itemID: 'drop-0' } },
      ],
    },
  ]);
});
