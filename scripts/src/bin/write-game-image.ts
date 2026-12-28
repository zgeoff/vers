import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { runRulesBuild } from '../rules/run-rules-build';

const root = resolve(import.meta.dir, '../../..');
const chains = resolve(root, 'modules/simulation/rules/chains');

const file = await runRulesBuild();

const input = z.looseObject({ name: z.string(), content: z.json() });
const recordedChain = z.looseObject({ input });
const recording = z.looseObject({ chains: z.array(recordedChain).length(19) });

const rawResults: unknown = await Bun.file(resolve(chains, 'results.json')).json();

const results = z.object({ results: recording }).parse(rawResults).results;

const rawContent: unknown = await Bun.file(resolve(chains, 'content.json')).json();

const document = z.looseObject({ counted: z.array(z.json()) });
const content = z.object({ content: document }).parse(rawContent).content;

if (
  !isDeepStrictEqual(
    content,
    results.chains.find((chain) => chain.input.name === 'win')?.input.content,
  )
) {
  throw new Error('Game image content differs from recording');
}

const served = {
  ...content,
  contentVersion: 'step8-gold-1',
  counted: [
    ...content.counted,
    { name: 'gold', title: 'Gold', trades: true, most: 1_000_000_000_000 },
  ],
};

// Replay must reproduce the released win with the exact document offered to players.
const win = results.chains.find((chain) => chain.input.name === 'win');

if (!win) {
  throw new Error('Missing win observation');
}

win.input.content = served;

const image = {
  checkedAgainst: null,
  rulesFile: { hash: file.hash, source: file.source, results },
  content: served,
};

await Bun.write(
  resolve(root, 'services/game/tmp/image.ts'),
  `export const image = ${JSON.stringify(image)} as const;\n`,
);
