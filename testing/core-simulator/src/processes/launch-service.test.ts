import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '../../create-world';

// it starts four real service processes and a fifth after the kill, which takes up to 5 s on a
// shared CI host, so only the simulator job's test:slow runs it
const slow = process.env['VERS_SLOW_SIMULATOR'] === '1';

test.skipIf(!slow)('it pays a fight whose game process died just before a save', async () => {
  const world = await createWorld({ seed: 5, hasProcesses: true });

  onTestFinished(() => world.stop());

  await world.run({ kind: 'kill-service', service: 'game', afterSaves: 2 });

  const answer = await world.run({ kind: 'earn-pay', device: 'laptop' });
  const rules = await world.rest();
  const state = await world.read();

  expect({ answer, rules, duringPlay: world.duringPlay, restarts: state.restarts }).toStrictEqual({
    answer: { kind: 'paid' },
    rules: [],
    duringPlay: [],
    restarts: ['game'],
  });

  // what the game process recorded in its file, which the rules check
  expect(state.player.clears).toHaveLength(1);
  expect(world.batches).not.toBeEmpty();
});
