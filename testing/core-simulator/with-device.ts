import { expect } from 'bun:test';
import assert from 'node:assert/strict';
import type { Device, LoadedRules } from '@vers/device';
import type { Controls, World } from './start-world';
import { startWorld } from './start-world';

export const start = {
  run: { kind: 'start' as const, nodeID: '0_0', activityID: 'map-fight' },
  leavesStageID: null,
};

export function turn() {
  return new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

export function required<T>(value: T | null | undefined): T {
  assert.ok(value !== undefined && value !== null);

  return value;
}

export async function readSaved(world: World, id = world.id) {
  const readAvatarResult = await world.store.readAvatar(id);

  return required(readAvatarResult);
}

export async function loadWorldRules(world: World, number: number) {
  const loaded = await world.loader.load(number);

  assert.equal(loaded.kind, 'loaded');

  return loaded;
}

export async function withDevice(
  controls: Controls,
  check: (world: World, device: Device) => Promise<void>,
) {
  const world = await startWorld(1, controls);

  try {
    const device = await world.open();

    await device.chooseAvatar(world.id);

    await check(world, device);
  } finally {
    await world.stop();
  }
}

export async function fight(world: World, device: Device) {
  const startStageResult = await device.startStage({ ...start, avatarID: world.id });

  expect(startStageResult.kind).toBe('written');

  world.advance(60_000);

  await turn();

  const saved = await readSaved(world, world.id);

  if (saved.play.openStage) {
    const loaded = await loadWorldRules(world, required(saved.play.openStage).version.number);

    await device.leaveStage({
      avatarID: world.id,
      stageID: required(loaded.rules.readCore(saved.play.core).openStage).id,
    });
  }

  await world.flush(device);
}

export async function until(check: () => boolean | Promise<boolean>, timeoutMs = 1500) {
  const deadline = performance.now() + timeoutMs;

  while (!(await check())) {
    if (performance.now() >= deadline) {
      throw new Error('condition timed out');
    }

    await (timeoutMs > 1500 ? Bun.sleep(50) : turn());
  }
}

// Only local play uses this two-enemy wave. Never deliver it to a game with different content.
export async function loadEncounter(
  load: () => Promise<LoadedRules>,
  long = false,
): Promise<LoadedRules> {
  const loaded = await load();

  assert.equal(loaded.kind, 'loaded');

  const rules = loaded.rules;

  return {
    ...loaded,
    rules: {
      ...rules,
      applyEntry(input, core, draft) {
        const encounter = input.content.encounter;
        const archetypes = [];

        for (const enemy of encounter.archetypes) {
          archetypes.push({
            ...enemy,
            baseLife: long ? 10_000 : 15,
            skills: [
              {
                id: 'weapon',
                attackMs: long ? 300_000 : 1000,
                leastMilli: 70_000,
                mostMilli: 70_000,
              },
            ],
          });
        }

        const content = {
          ...input.content,
          encounter: {
            ...encounter,
            tuning: { ...encounter.tuning, waveSizeMin: 2, waveSizeMax: 2 },
            archetypes,
          },
        };

        return rules.applyEntry({ ...input, content }, core, draft);
      },
    },
  };
}
