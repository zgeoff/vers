import type { Draft, SavedAccount } from '../types';

export function writeAccount(draft: Draft, value: SavedAccount) {
  draft.puts.push({ table: 'account', id: [value.accountID], value });
}
