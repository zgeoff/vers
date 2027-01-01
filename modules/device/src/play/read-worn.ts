import type { WornItems } from '@vers/rules';
import { parseBuildRecord } from '@vers/rules/contract';
import type { PlayStore } from '../types';

// what the avatar's own history says it wears, which a start has to name
export async function readWorn(
  store: Pick<PlayStore, 'readRecords'>,
  avatarID: string,
): Promise<WornItems> {
  const key = { kind: 'build', id: 'build' } as const;

  const records = await store.readRecords(avatarID, [key]);

  return parseBuildRecord(records.read(key)).worn;
}
