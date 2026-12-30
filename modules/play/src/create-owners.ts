import type { Clock } from '@vers/caller';
import type { LedgerTransaction } from '@vers/ledger';
import type { AvatarID } from '@vers/ledger-contract';
import type { NotAPromise, SQLiteFile, Tx } from '@vers/sqlite';

interface OwnerParts {
  readonly file: SQLiteFile;
  readonly clock: Clock;
  readonly transaction: (tx: Tx) => LedgerTransaction;
}

interface OwnerTransaction<Play> {
  readonly tx: Tx;
  readonly play: Play;
  readonly ledger: LedgerTransaction;
}

const idleMs = 60_000;

export function createOwners<Play>(
  parts: OwnerParts,
  readPlay: (tx: Tx, id: AvatarID) => Play,
  savePlay: (tx: Tx, id: AvatarID, play: Play) => void,
) {
  const clock = parts.clock;

  const cache = new Map<AvatarID, { play: Play; untilMs: number }>();

  let timer: ReturnType<typeof setTimeout> | undefined;

  const expireOwners = () => {
    clearTimeout(timer);

    const nowMs = clock.now();

    for (const [id, owner] of cache) {
      if (owner.untilMs > nowMs) {
        timer = setTimeout(expireOwners, owner.untilMs - nowMs);

        return;
      }

      cache.delete(id);
    }
  };

  const runAll = <Answer>(
    ids: ReadonlyArray<AvatarID>,
    work: (owners: ReadonlyArray<OwnerTransaction<Play>>) => NotAPromise<Answer>,
  ): Promise<Answer> => {
    const pending = new Map<AvatarID, OwnerTransaction<Play>>();

    const nowMs = clock.now();

    try {
      const result = parts.file.run<Answer>((tx) => {
        const ledger = parts.transaction(tx);

        const owners = ids.map((id) => {
          const existing = pending.get(id);

          if (existing) {
            return existing;
          }

          const cached = cache.get(id);

          const play =
            cached && cached.untilMs > nowMs ? structuredClone(cached.play) : readPlay(tx, id);

          const owner = { tx, play, ledger };

          pending.set(id, owner);

          return owner;
        });

        const answer = work(owners);

        for (const [id, owner] of pending) {
          savePlay(tx, id, owner.play);

          cache.delete(id);
          cache.set(id, { play: structuredClone(owner.play), untilMs: nowMs + idleMs });
        }

        return answer;
      });

      return Promise.resolve(result);
    } catch (error) {
      for (const id of ids) {
        cache.delete(id);
      }

      const failure = error instanceof Error ? error : new Error('Owner failed', { cause: error });

      return Promise.reject(failure);
    } finally {
      expireOwners();
    }
  };

  const run = <Answer>(
    id: AvatarID,
    work: (owner: OwnerTransaction<Play>) => NotAPromise<Answer>,
  ) =>
    runAll<Answer>([id], (owners) => {
      const [owner] = owners;

      if (!owner) {
        throw new Error('Missing owner');
      }

      return work(owner);
    });

  const stop = () => {
    clearTimeout(timer);

    cache.clear();
  };

  return { run, runAll, stop };
}
