import { createQueries } from '@vers/sqlite';
import type { SQLiteFile } from '@vers/sqlite';
import type { FeatureTables } from '../tables/feature.generated';

const queries =
  createQueries<Pick<FeatureTables, 'feature_cursors' | 'feature_removals' | 'feature_rows'>>();

// Each removal of a name raises its number. A file that has seen fewer still holds the rows of the
// feature that had the name then, which the feature that has it now can't read.
export function clearRemovedFeatures(
  file: SQLiteFile,
  removals: Readonly<Record<string, number>>,
): void {
  file.run<undefined>((tx) => {
    for (const [feature, count] of Object.entries(removals)) {
      const [seen] = tx.all(
        queries.selectFrom('feature_removals').select('removals').where('feature', '=', feature),
      );

      if ((seen?.removals ?? 0) >= count) {
        continue;
      }

      tx.all(queries.deleteFrom('feature_rows').where('feature', '=', feature));
      tx.all(queries.deleteFrom('feature_cursors').where('reader', '=', feature));

      tx.all(
        queries
          .insertInto('feature_removals')
          .values({ feature, removals: count, released: 0 })
          .onConflict((conflict) =>
            conflict.column('feature').doUpdateSet({ removals: count, released: 0 }),
          ),
      );
    }
  });
}
