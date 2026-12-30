import { pickRows } from './store/pick-rows';
import type { PlayRows } from './types';

export function collectRows(rows: PlayRows, accountID: string) {
  return pickRows(rows, 'avatar')
    .map((row) => row.value)
    .filter((row) => row.avatar.identity.accountID === accountID);
}
