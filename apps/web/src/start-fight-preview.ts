import { z } from 'zod';
import { checkRules } from './fight/check-rules';
import { runFight } from './fight/run-fight';
import type { FightStage } from './fight/types';

declare const RULES_HASH: string;
declare const INPUT_HASH: string;

async function readFile(path: string, hash: string) {
  const response = await fetch(path);

  if (!response.ok) {
    throw new Error('Missing fight data');
  }

  const buffer = await response.arrayBuffer();

  const bytes = new Uint8Array(buffer);

  await checkRules(bytes, hash);

  return bytes;
}

const line = z.strictObject({ stat: z.literal('fight/life'), amount: z.int() });

const skill = z.strictObject({
  id: z.string(),
  leastMilli: z.int(),
  mostMilli: z.int(),
  attackMs: z.int(),
});

const fighter = z.strictObject({ level: z.int(), lines: z.array(line), skills: z.array(skill) });
const enemy = fighter.extend({ kind: z.string(), xp: z.int() });
const condition = z.strictObject({ lifeMilli: z.int() });
const avatar = z.strictObject({ build: fighter, condition });
const encounter = z.strictObject({ kind: z.literal('waves'), waves: z.array(z.array(enemy)) });

const stageInput = z.strictObject({
  avatars: z.array(avatar),
  encounter,
  maximumMs: z.int(),
  seed: z.string(),
});

interface StageFactory {
  readonly createStage: (input: z.output<typeof stageInput>) => FightStage;
}

function hasStageFactory(value: unknown): value is StageFactory {
  return (
    typeof value === 'object' &&
    value !== null &&
    'createStage' in value &&
    typeof value.createStage === 'function'
  );
}

try {
  const bytes = await readFile('/rules.js', RULES_HASH);
  const data = await readFile('/input.json', INPUT_HASH);

  const value: unknown = JSON.parse(new TextDecoder().decode(data));
  const input = stageInput.parse(value);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
  let rules: unknown;

  try {
    rules = await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }

  if (!hasStageFactory(rules)) {
    throw new Error('Missing stage factory');
  }

  runFight(rules.createStage(input));
} catch {
  globalThis.postMessage(null);
}
