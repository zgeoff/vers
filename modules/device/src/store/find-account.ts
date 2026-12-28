import type { PlayRows } from '../types';
import { pickRows } from './pick-rows';

export function findAccount(rows: PlayRows, accountID: string) {
  return pickRows(rows, 'account').find((row) => row.id[0] === accountID)?.value;
}
