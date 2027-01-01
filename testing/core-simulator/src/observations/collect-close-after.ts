import type { World } from '../../start-world';

// The entry that ended the fight which `openID` started, or null while it is open.
export function collectCloseAfter(
  commits: ReadonlyArray<{ write: Pick<World['commits'][number]['write'], 'links'> }>,
  openID: string,
): string | null {
  const entries = commits
    .flatMap((commit) => commit.write.links)
    .flatMap((link) => (link.kind === 'entry' ? [link.entry] : []));

  const start = entries.findIndex((entry) => entry.id === openID);
  const after = start === -1 ? [] : entries.slice(start + 1);

  return after.find((entry) => entry.role === 'closes')?.id ?? null;
}
