import { LAST_PLAYED_KEY, PREFERENCES_STORE_NAME } from './constants';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';
import type { LastPlayedPreference } from './types';

export async function readLastPlayed(): Promise<LastPlayedPreference | undefined> {
  const db = await resolveCheckpointQueueDB();
  const record = await db.get(PREFERENCES_STORE_NAME, LAST_PLAYED_KEY);

  return record !== undefined && 'playedAtMs' in record ? record : undefined;
}
