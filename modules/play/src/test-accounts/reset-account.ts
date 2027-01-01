import type { Clock } from '@vers/caller';
import type { LedgerTransaction } from '@vers/ledger';
import type { Tx } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { createAvatar, createID, listAvatars } from '../create-avatar';
import { deleteAvatar } from '../delete-avatar';
import { readWriter } from '../open-avatar';
import type { GameParts } from '../types';
import type { ResetAccountInput } from './types';

type Ports = Clock & Pick<GameParts, 'random'> & Pick<LedgerTransaction, 'addAvatar' | 'endAvatar'>;

// a new avatar takes the place of each old one, because the ledger never takes an item's ID twice
// and a device drops what it saved of a deleted avatar
export function resetAccount(tx: Tx, input: ResetAccountInput, ports: Ports) {
  const player = { accountID: input.accountID, sessionID: null };
  const observed = readWriter(tx, player)?.sign_in_number ?? 0;
  const avatars = listAvatars(tx, player);

  for (const avatar of avatars) {
    const name = avatar.name;

    deleteAvatar(
      tx,
      player,
      { avatarID: avatar.avatarID, name },
      { now: ports.now, endAvatar: ports.endAvatar, observed },
    );

    if (input.keepsAvatars) {
      const requestID = createID(ports.random);
      const created = createAvatar(tx, player, { requestID, name, way: avatar.way }, ports);

      invariant(created.kind === 'created', 'The name of a deleted avatar is free');
    }
  }

  return { avatars: avatars.length };
}
