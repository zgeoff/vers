import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import {
  buildChains,
  buildGoldContent,
  playChains,
  withStages,
  withWaves,
} from '@vers/rules/fixtures';
import type { World } from '../../start-world';
import { readStable } from '../observations/read-stable';

type UpdatedWorld = Pick<
  World,
  | 'callGame'
  | 'isCalling'
  | 'passTime'
  | 'readContentStore'
  | 'recover'
  | 'releaseContent'
  | 'releaseRules'
  | 'restarts'
>;

// Makes new content or a new rules file live, as a release does while players are out there.
export async function shipUpdate(world: UpdatedWorld, part: 'content' | 'rules') {
  const before = await world.readContentStore().readLive();

  const answer = await (part === 'content'
    ? shipContent(world, before.number)
    : shipRules(world, before));

  return answer === 'added'
    ? ({ kind: 'shipped' } as const)
    : ({ kind: 'refused', reason: answer } as const);
}

// Each content has another number of waves than the one before it, from one to three, and as many
// stages to a run as waves to a stage.
async function shipContent(world: UpdatedWorld, number: number) {
  const answer = await world.readContentStore().readContent(null);

  assert.ok(answer.kind === 'found');

  const live = answer.content.activities[0]?.stages[0];

  assert.ok(live?.kind === 'waves');

  const waves = (live.waveCountMax % 3) + 1;
  const later = Array.from({ length: waves - 1 }, () => 1);
  const staged = withStages(buildGoldContent(), [1, ...later]);

  await world.releaseContent(withWaves(staged, { waveCountMin: waves, waveCountMax: waves }));

  const after = await world.readContentStore().readLive();

  return after.number === number ? 'unchanged' : 'added';
}

interface Live {
  readonly number: number;
  readonly fileHash: string;
}

// the same rules in a file of its own, which every device then has to fetch
async function shipRules(world: UpdatedWorld, live: Live) {
  const file = await readStable(
    () => world.callGame((game) => game.readRulesFile({ fileHash: live.fileHash })),
    world.recover,
  );

  const source = `${file.source}\n// released after version ${live.number}\n`;
  const hash = createHash('sha256').update(source).digest('hex');
  const files = createFakeRulesFiles(new Map([[hash, source]]));

  await files.prepare({
    number: 1,
    fileHash: hash,
    contentVersion: 'none',
    lowestAppNumber: 1,
    goodForMs: 0,
  });

  const loaded = await files.load(1);

  assert.ok(loaded.kind === 'loaded');

  const results = playChains(loaded.rules, buildChains().slice(0, 1));

  const answer = await world.releaseRules({ hash, source, results });

  return answer.kind === 'not-checked' ? waitForRetry(world, live.number) : answer.kind;
}

const LIMIT_MS = 15_000;

// A replay service that is busy with a fight takes the file at one of the game's own retries. The limit
// is real time, because the clock stands still while a check runs.
async function waitForRetry(world: UpdatedWorld, number: number) {
  const deadline = performance.now() + LIMIT_MS;
  const starts = countStarts(world);

  // the game keeps its retry in memory, so a restart ends it
  while (performance.now() < deadline && countStarts(world) === starts) {
    if (!world.isCalling()) {
      await world.passTime(1000);
    }

    // the replay service works in real time, and falls ever further behind a clock that races on
    await Bun.sleep(5);
    await world.recover();

    const live = await world.readContentStore().readLive();

    if (live.number !== number) {
      return 'added';
    }
  }

  return 'not-checked';
}

function countStarts(world: UpdatedWorld) {
  return world.restarts.filter((service) => service === 'game').length;
}
