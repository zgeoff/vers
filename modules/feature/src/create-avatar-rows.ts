import { createQueries } from '@vers/sqlite';
import type { SQLiteFile, Tx } from '@vers/sqlite';
import type { FeatureTables } from './tables/feature.generated';
import type { AvatarRows, RowSchema } from './types';

const queries = createQueries<Pick<FeatureTables, 'feature_rows'>>();

// the owner of the rows that all players of a feature share. No avatar has an empty ID
export const SHARED = '';

interface StoredTime {
  readonly due_at_ms?: number | null;
}

export function createAvatarRows<Row>(
  file: Pick<SQLiteFile, 'read' | 'run'>,
  feature: string,
  avatarID: string,
  schema: RowSchema<Row>,
): AvatarRows<Row> {
  const rows = queries
    .selectFrom('feature_rows')
    .select(['id', 'row'])
    .where('feature', '=', feature)
    .where('avatar_id', '=', avatarID);

  const parseRow = (stored: string) => schema.parse(JSON.parse(stored));

  const writeRow = (tx: Tx, id: string, value: Row | null, time: StoredTime) => {
    if (value === null) {
      tx.all(
        queries
          .deleteFrom('feature_rows')
          .where('feature', '=', feature)
          .where('avatar_id', '=', avatarID)
          .where('id', '=', id),
      );

      return;
    }

    const encoded = JSON.stringify(value);
    let row = encoded;
    const decoded = schema.safeParse(JSON.parse(encoded));

    if (!decoded.success) {
      // A schema may read JSON text and return a number or an object.
      // Store the text only when the same reader produces exactly this value.
      const text = schema.safeParse(encoded);

      if (!text.success || JSON.stringify(text.data) !== encoded) {
        throw decoded.error;
      }

      row = JSON.stringify(encoded);
    }

    if (new TextEncoder().encode(row).length > 16_384) {
      throw new RangeError('Row exceeds 16 KiB');
    }

    tx.all(
      queries
        .insertInto('feature_rows')
        .values({ id, feature, avatar_id: avatarID, row, ...time })
        .onConflict((conflict) =>
          conflict.columns(['feature', 'avatar_id', 'id']).doUpdateSet({ row, ...time }),
        ),
    );
  };

  return {
    read: (id) => {
      const [result] = file.read(rows.where('id', '=', id));

      return result ? parseRow(result.row) : null;
    },
    list: (afterID) =>
      file
        .read((afterID === null ? rows : rows.where('id', '>', afterID)).orderBy('id').limit(500))
        .map((entry) => ({ id: entry.id, row: parseRow(entry.row) })),
    update: (id, change, at) => {
      file.run((tx) => {
        if (!id || id.length > 200) {
          throw new RangeError('Invalid row ID');
        }

        const [stored] = tx.all(rows.where('id', '=', id));
        const current = stored ? parseRow(stored.row) : null;

        writeRow(tx, id, change(current), { due_at_ms: at?.dueAtMs ?? null });
      });
    },
    updateAll: (change) => {
      file.run<undefined>((tx) => {
        for (const entry of tx.all(rows.orderBy('id'))) {
          writeRow(tx, entry.id, change(parseRow(entry.row), entry.id), {});
        }
      });
    },
  };
}
