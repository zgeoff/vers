import { resolve } from 'node:path';
import { z } from 'zod';
import { runRulesBuild } from '../rules/run-rules-build';

const root = resolve(import.meta.dir, '../../..');

const file = await runRulesBuild();

const rawRecording: unknown = await Bun.file(
  resolve(root, 'modules/rules/chains/results.json'),
).json();

const chains = z.array(z.json()).min(1);
const recording = z.object({ results: z.looseObject({ chains }) });
const results = recording.parse(rawRecording).results;

const rawContent: unknown = await Bun.file(
  resolve(root, 'modules/play/starting-content.json'),
).json();

const content = z.record(z.string(), z.json()).parse(rawContent);

const image = {
  checkedAgainst: null,
  rulesFile: { hash: file.hash, source: file.source, results },
  content,
};

await Bun.write(
  resolve(root, 'services/game/tmp/image.ts'),
  `export const image = ${JSON.stringify(image)} as const;\n`,
);
