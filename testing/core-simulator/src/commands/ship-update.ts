import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import { buildChains, buildGoldContent, playChains } from '@vers/rules/fixtures';
import type { World } from '../../start-world';

type UpdatedWorld = Pick<
  World,
  'callGame' | 'readContentStore' | 'releaseContent' | 'releaseRules'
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

// a fight has one more wave after each version, and goes back to one after three
async function shipContent(world: UpdatedWorld, number: number) {
  const content = buildGoldContent();
  const encounter = content.encounter;
  const waves = (number % 3) + 1;
  const tuning = { ...encounter.tuning, waveCountMin: waves, waveCountMax: waves };

  await world.releaseContent({ ...content, encounter: { ...encounter, tuning } });

  const live = await world.readContentStore().readLive();

  return live.number === number ? 'unchanged' : 'added';
}

interface Live {
  readonly number: number;
  readonly fileHash: string;
}

// the same rules in a file of its own, which every device then has to fetch
async function shipRules(world: UpdatedWorld, live: Live) {
  const file = await world.callGame((game) => game.readRulesFile({ fileHash: live.fileHash }));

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

  return answer.kind;
}
