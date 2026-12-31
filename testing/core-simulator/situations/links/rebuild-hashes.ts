import type { Entry } from '@vers/chain';
import { isRecord } from '@zgeoff/std';

// Gives an entry the right result and ID for a value that the chain won't write, such as a fraction.
export function rebuildHashes(entry: Entry): Entry {
  const stated = entry.stated;
  const result = hashSorted('stated', stated);

  const id = hashSorted('entry', {
    avatarID: entry.avatarID,
    historyID: entry.historyID,
    previousID: entry.previousID,
    version: entry.version,
    kind: entry.kind,
    role: entry.role,
    body: entry.body,
    facts: entry.facts,
    playedMs: entry.playedMs,
    result,
  });

  return { ...entry, id, result };
}

function hashSorted(kind: string, value: unknown) {
  const text = JSON.stringify(value, (_key, child: unknown) =>
    isRecord(child)
      ? Object.fromEntries(
          Object.entries(child).toSorted(([left], [right]) => (left < right ? -1 : 1)),
        )
      : child,
  );

  return new Bun.CryptoHasher('sha256').update(`vers/${kind}/v1|${text}`).digest('hex');
}
