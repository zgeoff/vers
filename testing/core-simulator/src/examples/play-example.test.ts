import { expect, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { toSettledResult } from '@zgeoff/std';
import { createWorld } from '../../create-world';
import type { WorldKind } from '../types';
import { playExample } from './play-example';
import { readExamples } from './read-examples';

function setupTest() {
  return {
    readExamples: () => readExamples(join(import.meta.dir, '../../../../modules')),

    // one world at a time, because each one takes the process's only meter provider
    openWorld: async (kind: WorldKind, seed: number) => {
      const world = await createWorld({ kind, seed });

      let isOpen = true;

      const stop = async () => {
        if (isOpen) {
          isOpen = false;

          await world.stop();
        }
      };

      onTestFinished(stop);

      return { ...world, stop };
    },
  };
}

test('it leaves the same rows online and completely offline after each example', async () => {
  const ctx = setupTest();

  const examples = await ctx.readExamples();

  const rows = { online: new Map<string, unknown>(), offline: new Map<string, unknown>() };
  const broken: Array<string> = [];

  for (const example of examples) {
    for (const kind of ['online', 'offline'] as const) {
      const world = await ctx.openWorld(kind, 12);
      const played = await playExample(world, example);

      await world.stop();

      rows[kind].set(example.name, played.left);
      broken.push(...played.rules);
    }
  }

  expect(broken).toStrictEqual([]);
  expect(rows.offline).toStrictEqual(rows.online);
});

test('it refuses offline play and offline calls online, and keeps nothing of them', async () => {
  const ctx = setupTest();

  const examples = await ctx.readExamples();
  const offline = await ctx.openWorld('offline', 12);

  await offline.run({ kind: 'open-tab', device: 'laptop' });
  await offline.run({ kind: 'earn-pay' });

  const deliveries = offline.deliveries.filter((delivery) => delivery.input.links.length > 0);

  await offline.stop();

  // another seed, because the same one would give both avatars the same ID
  const online = await ctx.openWorld('online', 13);

  const before = online.readTables('game');
  const answers = [];

  for (const delivery of deliveries) {
    const sent = await toSettledResult(online.callGame((client) => client.deliver(delivery.input)));

    answers.push(sent.status);
  }

  const calls = [];

  for (const step of examples.flatMap((example) => example.steps)) {
    if (step.kind === 'call') {
      const answer = await online.callFeature(step.feature, step.name, step.sent, offline.avatarID);

      calls.push(answer);
    }
  }

  expect(answers).not.toBeEmpty();
  expect(new Set(answers)).toStrictEqual(new Set(['rejected']));
  expect(calls).toSatisfyAll((answer) => Bun.deepEquals(answer, { kind: 'no-such-avatar' }));
  expect(online.readTables('game')).toStrictEqual(before);
});
