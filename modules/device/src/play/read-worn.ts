import type { BuildRecord } from '@vers/rules';
import { parseBuildRecord } from '@vers/rules/contract';
import type { PlayStore } from '../types';

type Worn = Pick<BuildRecord, 'body-armour' | 'weapon'>;

// what the avatar's own history says it wears, which a start has to name
export async function readWorn(
  store: Pick<PlayStore, 'readRecords'>,
  avatarID: string,
): Promise<Worn> {
  const key = { kind: 'build', id: 'build' } as const;

  const records = await store.readRecords(avatarID, [key]);

  const build = parseBuildRecord(records.read(key));

  return { weapon: build.weapon, 'body-armour': build['body-armour'] };
}
