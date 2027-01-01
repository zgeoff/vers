import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { readFormattedList } from './build-lists';
import { readWorkingPaths } from './read-working-paths';
import { runInCopy } from './run-in-copy';
import type { Fault, RunInCopy } from './types';

const listPath = 'modules/fight/src/encounters/index.ts';
const contentPath = 'modules/play/starting-content.json';
const line = "export { createAmbush } from '../test-utils/ambush/index';\n";

const activity = {
  id: 'map-ambush',
  startCostMs: 1000,
  maximumMs: 1_800_000,
  encounter: { kind: 'ambush', afterMs: 3000, size: 2 },
};

const contentSchema = z.looseObject({ activities: z.array(z.unknown()) });

// Adds the tests' own kind of fight to a copy of the repo, as one line in the list and one activity
// in the content. The copy's checks then fail on any place that needs a case for it.
export async function runKindAddition(root: string): Promise<Array<Fault>> {
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const content = contentSchema.parse(JSON.parse(read(contentPath)));
  const activities = [...content.activities, activity];

  const document = await readFormattedList(contentPath, JSON.stringify({ ...content, activities }));

  const files = { [listPath]: `${read(listPath)}${line}`, [contentPath]: document };

  return runInCopy(root, { paths: readWorkingPaths(root), files }, runKindChecks);
}

async function runKindChecks(_copy: string, run: RunInCopy): Promise<Array<Fault>> {
  const steps = [
    ['scripts/src/bin/write-game-image.ts'],
    ['run', 'typecheck'],
    ['run', 'walls'],
    ['testing/foundation/src/bin/pay-fight.ts', activity.id],
  ];

  for (const command of steps) {
    if ((await run(command)) !== 0) {
      const message = `Fix what needs a case for a new kind of fight: bun ${command.join(' ')}`;

      return [{ check: 8, message }];
    }
  }

  return [];
}
