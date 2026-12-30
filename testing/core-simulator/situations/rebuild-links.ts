import { buildEntry, buildStep } from '@vers/chain';
import type { Entry } from '@vers/chain';
import type { ChainLink } from '@vers/play/contract';

type Change = (entry: Entry) => Entry;

// Changes the entries, then gives every link the ID and predecessor that an honest chain would have.
export function rebuildLinks(links: ReadonlyArray<ChainLink>, change: Change): Array<ChainLink> {
  const renamed = new Map<string, string>();

  const rename = (id: string) => renamed.get(id) ?? id;

  return links.map((link): ChainLink => {
    if (link.kind === 'step') {
      const old = link.step;

      const step = buildStep({
        ...old,
        openEntryID: rename(old.openEntryID),
        previousID: rename(old.previousID),
      });

      renamed.set(old.id, step.id);

      return { kind: 'step', step };
    }

    const changed = change(link.entry);

    const entry = buildEntry({
      ...changed,
      previousID: rename(changed.previousID),
      body: renameLastStep(changed.body, rename),
    });

    renamed.set(link.entry.id, entry.id);

    return { kind: 'entry', entry };
  });
}

function renameLastStep(body: Entry['body'], rename: (id: string) => string): Entry['body'] {
  if (body === null || typeof body !== 'object' || !('lastStepID' in body)) {
    return body;
  }

  const last = body['lastStepID'];

  return { ...body, lastStepID: typeof last === 'string' ? rename(last) : null };
}
