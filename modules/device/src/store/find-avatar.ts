import type { PlayRows } from '../types';
import { pickRows } from './pick-rows';

export function findAvatar(rows: PlayRows, avatarID: string) {
  return pickRows(rows, 'avatar').find((row) => row.id[0] === avatarID)?.value;
}
