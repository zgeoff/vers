import { join } from 'node:path';
import { buildGoldContent } from '@vers/rules/fixtures';
import { readExampleCalls } from './read-example-calls';
import type { Drawn } from './types';

export async function readDrawn(): Promise<Drawn> {
  const calls = await readExampleCalls(join(import.meta.dir, '../../../../modules'));

  return { calls, slots: buildGoldContent().gear.slots.map((slot) => slot.id) };
}
