import { join } from 'node:path';
import { buildGoldContent } from '@vers/rules/fixtures';
import { readExamples } from '../examples/read-examples';
import type { Drawn } from './types';

export async function readDrawn(): Promise<Drawn> {
  const examples = await readExamples(join(import.meta.dir, '../../../../modules'));

  return {
    calls: examples.flatMap((example) => example.steps.filter((step) => step.kind === 'call')),
    slots: buildGoldContent().gear.slots.map((slot) => slot.id),
  };
}
