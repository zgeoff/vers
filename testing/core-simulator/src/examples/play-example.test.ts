import { expect, onTestFinished, test } from 'bun:test';
import { toSettledResult } from '@zgeoff/std';
import { createWorld } from '../../create-world';
import type { WorldKind } from '../types';
import { EXAMPLES } from './constants';
import { playExample } from './play-example';

function setupTest() {
  return {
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

test.each(EXAMPLES)(
  'it leaves the same rows online and completely offline after $name',
  async (example) => {
    const ctx = setupTest();

    const online = await ctx.openWorld('online', 12);
    const played = await playExample(online, example);

    await online.stop();

    const offline = await ctx.openWorld('offline', 12);
    const local = await playExample(offline, example);

    expect([...played.rules, ...local.rules]).toStrictEqual([]);
    expect(local.left).toStrictEqual(played.left);
  },
);

test('it refuses offline play and offline calls online, and keeps nothing of them', async () => {
  const ctx = setupTest();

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

  for (const step of EXAMPLES.flatMap((example) => example.steps)) {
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
