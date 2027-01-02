import { NoReplyError } from '@vers/caller';
import type { Clock } from '@vers/caller';
import { createQueries } from '@vers/sqlite';
import type { SQLiteFile } from '@vers/sqlite';
import type { FeatureTables } from '../tables/feature.generated';
import type { FeatureLedger } from '../types';
import { recordHoldRelease } from './record-hold-release';

const queries = createQueries<Pick<FeatureTables, 'feature_removals'>>();
const HOUR_MS = 3_600_000;
const RETRY_MS = 10_000;

interface ReleaserParts {
  readonly file: SQLiteFile;
  readonly clock: Clock;
  readonly openLedger: (feature: string) => FeatureLedger;
  readonly removals: Readonly<Record<string, number>>;

  // the features that run now. One of them can have the name of a removed one
  readonly names: ReadonlySet<string>;
}

// Gives back what the removed features held. A name with no feature is asked about every hour,
// because a restored game can bring an old hold back. A name that another feature has now is asked
// about once, before that feature makes a hold of its own.
export function createHoldReleaser(parts: ReleaserParts) {
  const file = parts.file;
  const names = parts.names;
  const removed = Object.keys(parts.removals);

  const released = new Set(
    file
      .read(queries.selectFrom('feature_removals').select('feature').where('released', '=', 1))
      .map((row) => row.feature),
  );

  const releaseHolds = async (feature: string) => {
    const ledger = parts.openLedger(feature);

    let holds = await ledger.listHolds(null);

    while (holds.length > 0) {
      for (const hold of holds) {
        const holdID = hold.holdID;

        // the count is in the key, because a name can lose a later feature over the same hold ID
        const answer = await ledger.submit({
          key: `removed ${parts.removals[feature]} ${holdID}`,
          moves: [{ kind: 'release', holdID }],
          consents: [],
        });

        recordHoldRelease(feature, answer.kind);

        if (answer.kind === 'unknown') {
          throw new NoReplyError(`The game gave no answer about a hold of ${feature}`);
        }

        if (answer.kind !== 'done' && !(answer.kind === 'refused' && answer.why === 'hold-ended')) {
          throw new Error(`The game refused to release a hold of ${feature}: ${holdID}`);
        }
      }

      holds = await ledger.listHolds(holds.at(-1)?.holdID ?? null);
    }

    if (!released.has(feature)) {
      file.run<undefined>((tx) => {
        tx.all(
          queries
            .updateTable('feature_removals')
            .set({ released: 1 })
            .where('feature', '=', feature),
        );
      });

      released.add(feature);
    }
  };

  let nextAtMs = 0;

  return {
    isWaiting: (feature: string) =>
      names.has(feature) && removed.includes(feature) && !released.has(feature),
    next: async (): Promise<number> => {
      const nowMs = parts.clock.now();

      if (nowMs < nextAtMs) {
        return 1000;
      }

      nextAtMs = nowMs + RETRY_MS;

      const faults: Array<unknown> = [];

      // a name that fails keeps no other one waiting
      for (const feature of removed) {
        if (names.has(feature) && released.has(feature)) {
          continue;
        }

        try {
          await releaseHolds(feature);
        } catch (error) {
          faults.push(error);
        }
      }

      // the loop that reads the reports says when the game stays silent
      const refusals = faults.filter((fault) => !(fault instanceof NoReplyError));

      if (refusals.length > 0) {
        throw new AggregateError(refusals, 'The holds of a removed feature are still open');
      }

      if (faults.length === 0) {
        nextAtMs = nowMs + HOUR_MS;
      }

      return 1000;
    },
  };
}
