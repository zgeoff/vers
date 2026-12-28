import { resolvePrefix } from '../resolve-save';
import type { Row, SavedClose, State } from '../types';
import { updateClose } from './update-close';

export function writePrefix(state: State, row: Row, lastStoredID: string | null, reset: boolean) {
  const prefix = resolvePrefix(row.positions, lastStoredID, row.links[0]?.position ?? row.tip + 1);
  const avatar = row.avatar;
  const summary = avatar.summary;
  const stored = prefix.stored;

  if (stored !== undefined) {
    row.stored = stored;
  }

  avatar.sent = {
    ...avatar.sent,
    lastStoredID,
    endedBy: prefix.kind === 'missing' ? 'missing-link' : avatar.sent.endedBy,
  };

  avatar.summary = {
    ...summary,
    generation: reset ? ++state.sequence : summary.generation,
    closes: summary.closes.map((close): SavedClose => {
      if (
        close.historyID !== avatar.identity.historyID ||
        close.state === 'lost' ||
        (close.state === 'paid' && (!reset || (stored !== undefined && close.position <= stored)))
      ) {
        return close;
      }

      if (stored !== undefined && close.position <= stored) {
        return updateClose(close, { state: 'stored' });
      }

      if (prefix.kind === 'missing') {
        return close;
      }

      return updateClose(close, { state: 'unsent' });
    }),
  };
}
