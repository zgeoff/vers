import type { Entry } from '@vers/chain';
import type { Tx } from '@vers/sqlite';
import type { PlayTables } from '../tables/play.generated';
import type { createVersionStore } from './create-version-store';
import { measureGoodFor } from './measure-good-for';
import { pickVersionRefusal } from './pick-version-refusal';
import type { VersionRefusal } from './pick-version-refusal';
import { readTipVersion } from './read-tip-version';
import type { VersionHold } from './types';

type Avatar = Pick<PlayTables['play_avatars'], 'open_entry_id' | 'tip_entry_id'> & VersionHold;

interface VersionPorts {
  readonly nowMs: number;
  readonly retryAfterMs: number;
  readonly store: Pick<ReturnType<typeof createVersionStore>, 'playFormat' | 'readRow'>;
}

export function checkVersion(
  tx: Tx,
  avatar: Avatar,
  entry: Pick<Entry, 'id' | 'role' | 'version'>,
  ports: VersionPorts,
): VersionRefusal | null {
  const version = ports.store.readRow(entry.version);

  if (!version) {
    return { kind: 'wait', reason: 'version-not-known-yet', retryAfterMs: ports.retryAfterMs };
  }

  return pickVersionRefusal(entry, {
    isOwnFormat: version.play_format === ports.store.playFormat,
    isStageOpen: avatar.open_entry_id !== null,
    goodForMs: measureGoodFor(version.replaced_at_ms, avatar, ports.nowMs),
    tipVersion: readTipVersion(tx, avatar),
  });
}
