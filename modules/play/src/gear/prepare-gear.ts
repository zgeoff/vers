import type { Tx } from '@vers/sqlite';
import type { GearInput, Player, PreparedGear } from '../types';
import { parseStoredFact } from './parse-stored-fact';
import { probeOwnHistory } from './probe-own-history';
import { readRightRow } from './read-right-row';
import { readWearFact } from './read-wear-fact';
import type { RightReader } from './types';
import { writeRights } from './write-rights';

export function prepareGear(
  tx: Tx,
  player: Player,
  input: GearInput,
  ledger: RightReader,
): PreparedGear {
  if (!probeOwnHistory(tx, player, input)) {
    return { kind: 'refused' };
  }

  const row = readRightRow(tx, input);
  const fact = readWearFact(input, ledger);

  if (!fact) {
    return { kind: 'refused' };
  }

  if (row) {
    return row.returned_at_ms === null && row.item_id === input.itemID
      ? { kind: 'ready', fact: parseStoredFact(row.fact_json) }
      : { kind: 'refused' };
  }

  return writeRights(tx, input.avatarID, [{ right: input, fact }])
    ? { kind: 'ready', fact }
    : { kind: 'refused' };
}
