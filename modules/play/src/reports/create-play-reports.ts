import type { Report } from '@vers/report';
import { createQueries } from '@vers/sqlite';
import type { SQLiteFile, Tx } from '@vers/sqlite';
import type { ReportsTables } from '../tables/reports.generated';
import type { PlayReport, ReportPage } from '../types';
import { buildPlayReport } from './build-play-report';

interface Tables extends ReportsTables {
  sqlite_sequence: { name: string; seq: number };
}

const queries = createQueries<Tables>();

export function createPlayReports(file: SQLiteFile) {
  let acknowledged = 0;

  const readReports = (after: number, limit: number): Promise<ReportPage> => {
    try {
      if (
        !Number.isSafeInteger(after) ||
        after < 0 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 500
      ) {
        throw new RangeError('Invalid report request');
      }

      const [sequence] = file.read(
        queries.selectFrom('sqlite_sequence').select('seq').where('name', '=', 'reports_play'),
      );

      const latest = sequence?.seq ?? 0;

      if (after > latest) {
        throw new RangeError('Report cursor ahead of game');
      }

      const rows = file.read(
        queries
          .selectFrom('reports_play')
          .selectAll()
          .where('position', '>', after)
          .orderBy('position')
          .limit(limit),
      );

      if (rows.length !== Math.min(limit, latest - after)) {
        throw new RangeError('Missing play reports');
      }

      const reports = rows.map((row, index) => {
        if (row.position !== after + index + 1) {
          throw new RangeError('Missing play reports');
        }

        const report: unknown = JSON.parse(row.report);

        if (
          !isPlayReport(report) ||
          report.avatarID !== row.avatar_id ||
          report.number !== row.number
        ) {
          throw new TypeError('Invalid play report');
        }

        return report;
      });

      acknowledged = Math.max(acknowledged, after);

      return Promise.resolve({ kind: 'reports', reports, last: after + reports.length });
    } catch (error) {
      const reason =
        error instanceof Error ? error : new Error('Report read failed', { cause: error });

      return Promise.reject(reason);
    }
  };

  const prune = (nowMs: number) => {
    file.run<undefined>((tx) => {
      tx.all(
        queries
          .deleteFrom('reports_play')
          .where('position', '<=', acknowledged)
          .where('saved_at_ms', '<', nowMs - 30 * 86_400_000),
      );
    });
  };

  return { add, readReports, prune, append };
}

function isPlayReport(value: unknown): value is PlayReport {
  return (
    typeof value === 'object' &&
    value !== null &&
    'stream' in value &&
    value.stream === 'play' &&
    'avatarID' in value &&
    typeof value.avatarID === 'string' &&
    'number' in value &&
    Number.isSafeInteger(value.number) &&
    'playedAtMs' in value &&
    Number.isSafeInteger(value.playedAtMs) &&
    'worn' in value &&
    Array.isArray(value.worn) &&
    value.worn.length <= 2 &&
    value.worn.every(isWorn) &&
    'figures' in value &&
    Array.isArray(value.figures) &&
    value.figures.length > 0 &&
    value.figures.length <= 200 &&
    value.figures.every(isFigure) &&
    value.figures.every(
      (figure, index, figures) => (figure.name === 'play/xp') === (index === figures.length - 1),
    )
  );
}

function isWorn(value: unknown) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'itemID' in value &&
    typeof value.itemID === 'string' &&
    'class' in value &&
    typeof value.class === 'string' &&
    'lentBy' in value &&
    value.lentBy === null
  );
}

function isFigure(value: unknown): value is Report['figures'][number] {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    (value.name === 'fight/kills' || value.name === 'play/xp') &&
    'subject' in value &&
    typeof value.subject === 'string' &&
    'amount' in value &&
    typeof value.amount === 'number' &&
    Number.isSafeInteger(value.amount) &&
    value.amount >= 0
  );
}

function add(tx: Tx, input: Parameters<typeof buildPlayReport>[0], savedAtMs: number) {
  const report = buildPlayReport(input);

  tx.all(
    queries.insertInto('reports_play').values({
      avatar_id: report.avatarID,
      number: report.number,
      report: JSON.stringify(report),
      saved_at_ms: savedAtMs,
    }),
  );

  return report;
}

function append(
  tx: Tx,
  input: Omit<Parameters<typeof buildPlayReport>[0], 'previous'>,
  savedAtMs: number,
) {
  const [previous] = tx.all(
    queries
      .selectFrom('reports_heads')
      .select(['number', 'played_at_ms as playedAtMs'])
      .where('avatar_id', '=', input.entry.avatarID),
  );

  const report = add(tx, { ...input, previous: previous ?? null }, savedAtMs);
  const values = { number: report.number, played_at_ms: report.playedAtMs };

  tx.all(
    queries
      .insertInto('reports_heads')
      .values({ avatar_id: report.avatarID, ...values })
      .onConflict((conflict) => conflict.column('avatar_id').doUpdateSet(values)),
  );
}
