import type { State } from './types';

export function collectRows(state: State, accountID: string) {
  return [...state.rows.values()].filter((row) => row.avatar.identity.accountID === accountID);
}
