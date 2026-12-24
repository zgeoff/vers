import { createDB } from '@vers/db';
import { readCurrentSimVersion, readSimVersion } from '@vers/sim-registry';
import type { SimVersionRow } from '@vers/sim-registry';
import { requireEnvVar } from '../utils/require-env-var';

interface SimVersionRows {
  readonly current: SimVersionRow | undefined;
  readonly registered: SimVersionRow | undefined;
}

export async function readSimVersionRows(engineHash: string): Promise<SimVersionRows> {
  const databaseURL = requireEnvVar(
    'DATABASE_URL',
    'the sim-version reconcile reads the sim_versions registry',
  );

  const db = createDB({ databaseURL });

  const current = await readCurrentSimVersion(db);
  const registered = await readSimVersion(db, engineHash);

  await db.destroy();

  return { current, registered };
}
