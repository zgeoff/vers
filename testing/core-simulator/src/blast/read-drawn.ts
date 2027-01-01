import { join } from 'node:path';
import { buildGoldContent } from '@vers/rules/fixtures';
import type { Drawn } from './pick-steps';
import { readExampleCalls } from './read-example-calls';

export async function readDrawn(): Promise<Drawn> {
  const calls = await readExampleCalls(join(import.meta.dir, '../../../../modules'));

  return { calls, slots: buildGoldContent().gear.slots.map((slot) => slot.id) };
}
