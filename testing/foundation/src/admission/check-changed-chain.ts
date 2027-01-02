import assert from 'node:assert/strict';
import { unbuilt } from '@vers/caller';
import { startGame } from '@vers/play';
import type { GameParts, RulesSource } from '@vers/play';
import { gameShape } from '@vers/play/tables';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import { buildChains, buildContent, playChains } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';

export async function checkChangedChain(
  file: RulesSource,
  replay: GameParts['replay'],
  expected: unknown,
) {
  const files = createFakeRulesFiles(new Map([[file.hash, file.source]]));
  const content = buildContent();

  const prepared = await files.prepare({
    number: 1,
    fileHash: file.hash,
    contentVersion: content.contentVersion,
    lowestAppNumber: 1,
    goodForMs: 259_200_000,
  });

  assert.equal(prepared.kind, 'ready');

  const loaded = await files.load(1);

  assert.ok(loaded.kind === 'loaded');

  const results = playChains(loaded.rules, buildChains());

  assert.deepEqual(results, expected);

  const last = results.chains.at(-1);

  assert.ok(last);

  const chains = results.chains.with(results.chains.length - 1, {
    ...last,
    result: [{ result: 'changed' }],
  });

  const engine = openBunEngine(':memory:');
  const opened = openFile(engine, gameShape);

  assert.ok(opened.kind === 'opened');

  const game = await startGame({
    link: { open: () => Promise.resolve({ stop: () => Promise.resolve() }) },
    file: opened.file,
    keys: { readCraftKey: unbuilt, readNodeKey: unbuilt, readStageKey: unbuilt },
    replay,
    signer: { isSigned: unbuilt },
    limits: {},
    retired: [],
    dayLimitMs: null,
    clock: { now: Date.now },
    random: unbuilt,
    reportError: () => {},
  });

  try {
    const outcome = await game.addVersion({
      checkedAgainst: null,
      rulesFile: { ...file, results: { ...results, chains } },
      content: { kind: 'released', document: content },
    });

    assert.deepEqual(outcome, { kind: 'chain-differs', chain: last.input.name });
    assert.deepEqual(engine.all('SELECT number FROM play_rules_versions', []), []);
  } finally {
    await game.stop();
  }
}
