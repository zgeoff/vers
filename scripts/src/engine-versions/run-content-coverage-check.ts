import { readCurrentContentVersion } from '@vers/content-registry';
import { createDB } from '@vers/db';
import { readCurrentSimVersion } from '@vers/sim-registry';
import { requireEnvVar } from '../utils/require-env-var';
import { findContentCoverageGap } from './find-content-coverage-gap';

// a content publish that outruns the engine strands every start at SIM_VERSION_EXPIRED; the
// check holds the ordering the activity admission assumes
export async function runContentCoverageCheck(): Promise<void> {
  const databaseURL = requireEnvVar(
    'DATABASE_URL',
    'the content coverage check reads the sim-version and content registries',
  );

  const db = createDB({ databaseURL });

  try {
    const [engine, currentContentVersion] = await Promise.all([
      readCurrentSimVersion(db),
      readCurrentContentVersion(db),
    ]);

    const gap = findContentCoverageGap({
      contentVersion: currentContentVersion,
      maxContentVersion: engine?.maxContentVersion,
    });

    if (gap === null) {
      console.log('✓ content coverage — the active engine covers the current content version');

      return;
    }

    console.error(`✗ content coverage — ${gap}`);

    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
}
