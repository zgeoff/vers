import type { PendingStopIntent, PreferenceRecord } from './types';

// a device that last ran an older build holds one bare stop where this build holds a list
export function parsePendingStopIntents(
  record: PreferenceRecord | undefined,
): ReadonlyArray<PendingStopIntent> {
  if (record === undefined) {
    return [];
  }

  if ('stops' in record) {
    return record.stops;
  }

  return 'activityID' in record && 'avatarID' in record && !('scopeID' in record) ? [record] : [];
}
