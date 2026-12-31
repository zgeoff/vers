import { stringifyCanonical } from '@vers/canonical-json';
import type { Json } from '@vers/canonical-json';
import type { AccountID, AvatarID } from '../types';

interface Yes {
  readonly accountID: AccountID;
  readonly by: AvatarID;
  readonly feature: string;
  readonly key: string;
  readonly moves: Json;
  readonly untilMs: number;
}

export function writeYes(yes: Yes): string {
  return stringifyCanonical({
    accountID: yes.accountID,
    by: yes.by,
    feature: yes.feature,
    key: yes.key,
    moves: yes.moves,
    untilMs: yes.untilMs,
  });
}
