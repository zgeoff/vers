import type { CheckpointBatchEntry } from '@vers/contract-activity';
import { ActivityCheckpointType } from '@vers/idle-core';
import { isOneOf } from '@zgeoff/std';
import type { LastPlayedPreference } from './types';

const ENDINGS = [ActivityCheckpointType.Completed, ActivityCheckpointType.Failed] as const;

export function buildLastPlayed(
  activityID: string,
  entry: Readonly<CheckpointBatchEntry>,
  playedAtMs: number,
): LastPlayedPreference {
  const type = entry.payload.type;

  return {
    activityID,
    playedAtMs,
    version: entry.version,
    ...(isOneOf(type, ENDINGS) && { endedAs: type }),
  };
}
