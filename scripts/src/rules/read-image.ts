import { resolve } from 'node:path';
import { z } from 'zod';
import { runRulesBuild } from './run-rules-build';

const chains = z.array(z.json()).min(1);
const recording = z.object({ results: z.looseObject({ chains }) });
const contentSchema = z.record(z.string(), z.json());

// The rules, what they answered when they were recorded, and the content that vers starts with.
export async function readImage() {
  const root = resolve(import.meta.dir, '../../..');

  const file = await runRulesBuild();

  const recorded: unknown = await Bun.file(
    resolve(root, 'modules/rules/chains/results.json'),
  ).json();

  const content: unknown = await Bun.file(
    resolve(root, 'modules/play/starting-content.json'),
  ).json();

  return {
    checkedAgainst: null,
    rulesFile: {
      hash: file.hash,
      source: file.source,
      results: recording.parse(recorded).results,
    },
    content: contentSchema.parse(content),
  };
}
