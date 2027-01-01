import { createChainPlayer, readReplayRules } from '@vers/replay/core';
import { isRulesFile } from '@vers/rules/contract';
import { readRules, readRulesSource } from '../read-rules';
import { runFixtures } from '../run-fixtures';

const [file, hash, recorded] = Bun.argv.slice(2);

if (file === undefined || hash === undefined || recorded === undefined) {
  throw new Error('Missing replay inputs');
}

const input = { source: await readRulesSource(file), hash };

const rules = await readReplayRules(input, readRules);

if (!isRulesFile(rules)) {
  throw new Error('Invalid rules exports');
}

const results = runFixtures(rules);

const expected: unknown = await Bun.file(recorded).json();

if (!isRecording(expected, results)) {
  throw new Error('Compiled fixtures differ from the recording');
}

const playChains = createChainPlayer(readRules);

const answer = await playChains(input, expected.results.chains);

if (answer.kind !== 'match') {
  throw new Error('Replay rejected the recorded chains');
}

console.log(JSON.stringify(results));

function isRecording(
  value: unknown,
  actual: ReturnType<typeof runFixtures>,
): value is ReturnType<typeof runFixtures> {
  return Bun.deepEquals(value, actual);
}
