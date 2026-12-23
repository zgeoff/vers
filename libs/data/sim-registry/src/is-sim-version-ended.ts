import type { SimVersionRow } from './types';

interface SimVersionEndContext {
  readonly currentEngineHash: string | undefined;
  readonly now: Date;
}

export function isSimVersionEnded(
  row: Readonly<Pick<SimVersionRow, 'engineHash' | 'retainedUntil' | 'status'>>,
  context: SimVersionEndContext,
): boolean {
  if (row.status === 'pruned') {
    return true;
  }

  // a version's retention days start when another replaces it, so the date the current one carries
  // ends nothing
  if (row.engineHash === context.currentEngineHash) {
    return false;
  }

  return row.retainedUntil <= context.now;
}
