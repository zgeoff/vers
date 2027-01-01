import type { PlayPorts, SavedAvatar, SavedClose } from '../types';
import type { SavedRules } from './read-saved-rules';
import type { ShownLevelUps } from './types';

// How many levels each time away gained that the player hasn't been told of. One whose first or last
// fight isn't kept here any more is left out, because nothing else says the XP that it began with.
export async function readLevelUps(
  store: Pick<PlayPorts['store'], 'readEntries'>,
  avatar: SavedAvatar,
  saved: SavedRules | null,
): Promise<ReadonlyArray<ShownLevelUps>> {
  const spans = collectSpans(avatar.summary.closes);

  if (!saved || spans.length === 0) {
    return [];
  }

  const entries = await store.readEntries(
    avatar.identity.avatarID,
    spans.flatMap((span) => [span.first.position, span.last.position]),
  );

  const rules = saved.rules;

  const cores = new Map(entries.map((entry) => [entry.id, entry.stated.core]));

  return spans.flatMap((span) => {
    const first = cores.get(span.first.entryID);
    const last = cores.get(span.last.entryID);

    if (first === undefined || last === undefined) {
      return [];
    }

    const firstCore = rules.readCore(first);
    const before = rules.pickLevel({ ...firstCore, xp: firstCore.xp - span.first.xp });
    const after = rules.pickLevel(rules.readCore(last));

    return [{ absenceID: span.absenceID, count: Math.max(0, after - before) }];
  });
}

interface Span {
  readonly absenceID: string;
  readonly first: SavedClose;
  readonly last: SavedClose;
}

function collectSpans(closes: ReadonlyArray<SavedClose>): ReadonlyArray<Span> {
  const spans = new Map<string, Span>();

  for (const close of closes) {
    const absenceID = close.absenceID;

    if (absenceID !== null && !close.seen && close.state !== 'lost') {
      const first = spans.get(absenceID)?.first ?? close;

      spans.set(absenceID, { absenceID, first, last: close });
    }
  }

  return [...spans.values()];
}
