import { resolvePrefix } from '../resolve-save';
import type { AvatarRow, Draft, Place, SavedClose } from '../types';
import { buildNumber } from './build-number';
import { updateClose } from './update-close';

interface Prefix {
  readonly lastStoredID: string | null;
  readonly place: Place | null;
  readonly reset: boolean;
}

export function writePrefix(draft: Draft, row: AvatarRow, input: Prefix): AvatarRow {
  const lastStoredID = input.lastStoredID;
  const place = input.place;
  const reset = input.reset;
  const known = place ? ([[lastStoredID, place]] as const) : [];

  const places = new Map(known);

  const prefix = resolvePrefix(places, lastStoredID, row.firstLink);
  const avatar = row.avatar;
  const summary = avatar.summary;
  const stored = prefix.stored;

  return {
    ...row,
    stored: {
      position: stored ?? row.stored.position,
      playedMs: Math.max(place?.playedMs ?? 0, row.baseMs),
    },
    avatar: {
      ...avatar,
      sent: {
        ...avatar.sent,
        lastStoredID,
        endedBy: avatar.sent.endedBy ?? (prefix.kind === 'missing' ? 'missing-link' : null),
      },
      summary: {
        ...summary,
        generation: reset ? buildNumber(draft) : summary.generation,
        closes: summary.closes.map((close): SavedClose => {
          if (
            close.historyID !== avatar.identity.historyID ||
            close.state === 'lost' ||
            (close.state === 'paid' &&
              (!reset || (stored !== undefined && close.position <= stored)))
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
      },
    },
  };
}
