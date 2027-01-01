import { z } from 'zod';
import type { SavedCommit } from '../types';

interface SavedLinks extends Pick<SavedCommit, 'device'> {
  readonly write: Pick<SavedCommit['write'], 'links'>;
}

// the avatar as it was after an entry, whichever device saved it
interface Reached {
  readonly xp: number;
  readonly cleared: ReadonlySet<string>;
  readonly closes: number;
  readonly openID: string | null;
}

interface SavedFight {
  readonly avatarID: string;

  // the entry that ended the fight, or the one that began it while it is open
  readonly closeID: string;
  readonly device: string;
  readonly historyID: string;
  readonly isOpen: boolean;
  readonly playedMs: number;
}

interface SavedClose {
  readonly avatarID: string;
  readonly closeID: string;
  readonly xp: number;
  readonly clear: number | null;
  readonly reportID: string;
}

const START: Reached = { xp: 0, cleared: new Set(), closes: 0, openID: null };
const keySchema = z.object({ id: z.string() });
const clearSchema = z.object({ isCleared: z.literal(true) });
const coreSchema = z.object({ xp: z.number() });

// What each saved fight should pay, from the entry before it on its own chain. Two devices can each save a
// fight after the same entry, and only one of them lands.
export function collectFights(commits: ReadonlyArray<SavedLinks>) {
  const reached = new Map<string, Reached>();
  const opened = new Map<string, SavedFight>();

  const closes: Array<SavedClose> = [];
  const ended: Array<SavedFight> = [];

  for (const commit of commits) {
    for (const link of commit.write.links) {
      if (link.kind !== 'entry') {
        continue;
      }

      const entry = link.entry;
      const before = reached.get(entry.previousID) ?? START;

      const fight = {
        avatarID: entry.avatarID,
        closeID: entry.id,
        device: commit.device,
        historyID: entry.historyID,
      };

      if (entry.role === 'opens') {
        opened.set(entry.id, { ...fight, isOpen: true, playedMs: 0 });
        reached.set(entry.id, { ...before, openID: entry.id });
      } else if (entry.role === 'closes') {
        const xp = coreSchema.parse(entry.stated.core).xp;

        const fresh = entry.stated.puts
          .filter((row) => clearSchema.safeParse(row.value).success)
          .map((row) => keySchema.parse(row.key).id)
          .filter((id) => !before.cleared.has(id));

        const place = fresh.at(-1)?.split('_')[0];

        opened.delete(before.openID ?? '');
        ended.push({ ...fight, isOpen: false, playedMs: entry.playedMs });

        closes.push({
          avatarID: entry.avatarID,
          closeID: entry.id,
          xp: xp - before.xp,
          clear: place === undefined ? null : Number(place),
          reportID: String(before.closes + 1),
        });

        reached.set(entry.id, {
          xp,
          cleared: new Set([...before.cleared, ...fresh]),
          closes: before.closes + 1,
          openID: null,
        });
      } else {
        reached.set(entry.id, before);
      }
    }
  }

  return { closes, fights: [...ended, ...opened.values()] };
}
