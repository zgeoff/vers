import { getLogger } from '@logtape/logtape';
import { metrics } from '@opentelemetry/api';
import type { BatchObservableCallback } from '@opentelemetry/api';
import type { CallsToGame, ReportPage } from '@vers/play/contract';
import { MAX_WORN } from '@vers/report';
import type { FigureName, Report } from '@vers/report';
import { ReplacedError, StorageError, createQueries } from '@vers/sqlite';
import type { SQLiteFile, Tx } from '@vers/sqlite';
import { z } from 'zod';
import { createAvatarRows } from './create-avatar-rows';
import { recordReportFailure } from './record-report-failure';
import type { Feature } from './types';

interface Tables {
  feature_cursors: { reader: string; position: number };
  feature_numbers: { stream: string; avatar_id: string; number: number };
  feature_reports: {
    position?: number;
    stream: string;
    avatar_id: string;
    number: number;
    report: string;
    saved_at_ms: number;
  };
}

const meter = metrics.getMeter('@vers/feature');

const pending = meter.createObservableGauge('vers.features.pending_reports', {
  description: 'Reports waiting for the reader',
  unit: '{report}',
});

const age = meter.createObservableGauge('vers.features.oldest_report_age', {
  description: 'Time since the kit copied the oldest unread report',
  unit: 'ms',
});

const queries = createQueries<Tables>();

const figureSchema = z.strictObject({
  name: z.enum(['fight/kills', 'play/xp']),
  subject: z.string(),
  amount: z.int().nonnegative(),
});

const wornSchema = z.strictObject({
  itemID: z.string().min(1),
  class: z.string().min(1),
});

// A stored report may hold a figure of a feature that has since gone, so any name passes here.
const storedFigureSchema = figureSchema.extend({
  name: z.custom<FigureName>((name) => typeof name === 'string'),
});

const storedReportSchema = z.strictObject({
  stream: z.string().min(1),
  avatarID: z.string().min(1),
  number: z.int().positive(),
  playedAtMs: z.int().nonnegative(),
  worn: z.array(wornSchema).max(MAX_WORN),
  figures: z.array(storedFigureSchema).min(1).max(200),
});

const playReportSchema = storedReportSchema
  .extend({ stream: z.literal('play'), figures: z.array(figureSchema).min(1).max(200) })
  .refine(
    (report) =>
      report.figures.at(-1)?.name === 'play/xp' &&
      report.figures.slice(0, -1).every((figure) => figure.name !== 'play/xp'),
  );

// The kit asks the game for reports once a second. Reading its own copy costs no call, so a feature
// hears of a fight soon after the copy does.
const READ_AGAIN_MS = 250;

export function createReportReader(file: SQLiteFile) {
  const after = () => file.read(readCursor('play'))[0]?.position ?? 0;

  const copy = (requested: number, page: ReportPage, savedAtMs: number) => {
    file.run<undefined>((tx) => {
      const current = tx.all(readCursor('play'))[0]?.position;

      if (current !== requested) {
        if (current !== undefined && requested < current && page.last <= current) {
          return;
        }

        throw new RangeError('Unexpected copy cursor');
      }

      if (page.reports.length > 500 || page.last !== requested + page.reports.length) {
        throw new RangeError('Unexpected page boundary');
      }

      for (const value of page.reports) {
        const report = playReportSchema.parse(value);

        if (report.number !== readNextNumber(tx, report)) {
          throw new RangeError('Unexpected report number');
        }

        writeReport(tx, report, savedAtMs);
      }

      // every write is copied to the backup, and an idle game answers with no reports each second
      if (page.reports.length > 0) {
        writeCursor(tx, 'play', page.last);
      }
    });
  };

  const register = <Row, ID extends string>(
    feature: Pick<
      Feature<ID, Row, Record<string, never>>,
      'figures' | 'id' | 'rowSchema' | 'onReport'
    >,
  ) => {
    const id = feature.id;
    const onReport = feature.onReport;

    const declared: ReadonlySet<string> = new Set(feature.figures);

    if (id === 'play' || !onReport) {
      throw new TypeError('Expected a feature reader');
    }

    file.run<undefined>((tx) => {
      const [latest] = tx.all(
        queries
          .selectFrom('feature_reports')
          .select('position')
          .orderBy('position', 'desc')
          .limit(1),
      );

      tx.all(
        queries
          .insertInto('feature_cursors')
          .values({ reader: id, position: latest?.position ?? 0 })
          .onConflict((conflict) => conflict.column('reader').doNothing()),
      );
    });

    let single = false;
    let delay = 0;

    return () => {
      const limit = single ? 1 : 100;
      let failed = false;

      try {
        const count = file.run((tx) => {
          const [cursor] = tx.all(readCursor(id));

          if (!cursor) {
            throw new Error('Missing reader');
          }

          const rows = tx.all(
            queries
              .selectFrom('feature_reports')
              .select(['position', 'stream', 'report', 'saved_at_ms'])
              .where('position', '>', cursor.position)
              .orderBy('position')
              .limit(limit),
          );

          for (const row of rows) {
            if (row.stream === id) {
              continue;
            }

            const report = storedReportSchema.parse(JSON.parse(row.report));

            failed = true;

            const invoke: (...args: Parameters<NonNullable<typeof onReport>>) => unknown = onReport;

            const result = invoke(report, {
              rows: createAvatarRows(
                { read: tx.all, run: (work) => work(tx) },
                id,
                report.avatarID,
                feature.rowSchema,
              ),
              sendReport: (figures) => {
                const undeclared = figures.find((figure) => !declared.has(figure.name));

                if (undeclared) {
                  throw new TypeError(`${id} declares no figure ${undeclared.name}`);
                }

                const avatarID = report.avatarID;
                const number = readNextNumber(tx, { stream: id, avatarID });
                const sent = { ...report, stream: id, number, figures };

                writeReport(tx, storedReportSchema.parse(sent), row.saved_at_ms);
              },
            });

            if (result !== undefined) {
              throw new TypeError('Report handler must be synchronous');
            }

            failed = false;
          }

          const last = rows.at(-1)?.position;

          if (last !== undefined) {
            writeCursor(tx, id, last);
          }

          return rows.length;
        });

        delay = 0;

        if (count < limit) {
          single = false;
        }

        return count === limit ? 0 : READ_AGAIN_MS;
      } catch (error) {
        if (!failed || error instanceof StorageError || error instanceof ReplacedError) {
          throw error;
        }

        recordReportFailure(id);

        if (!single) {
          single = true;

          return 0;
        }

        delay = Math.min(300_000, delay * 2 || 1000);

        return delay;
      }
    };
  };

  let retry = 0;

  const poll = async (readReports: CallsToGame['readReports'], now: () => number) => {
    const requested = after();

    const page = await readReports(requested, 500);

    if (page.kind === 'unknown') {
      retry = Math.min(60_000, retry * 2 || 1000);

      return retry;
    }

    copy(requested, page, now());

    retry = 0;

    return page.reports.length === 500 ? 0 : 1000;
  };

  const prune = () => {
    file.run<undefined>((tx) => {
      const [first] = tx.all(
        queries
          .selectFrom('feature_cursors')
          .select('position')
          .where('reader', '!=', 'play')
          .orderBy('position')
          .limit(1),
      );

      // SQLite writes to the file for a delete with no condition, even when the table is empty
      const remove = queries.deleteFrom('feature_reports');

      const query = first
        ? remove.where('position', '<=', first.position)
        : remove.where('position', '>', 0);

      tx.all(query);
    });
  };

  const readBacklog = () =>
    file.read(
      queries
        .selectFrom('feature_cursors as cursor')
        .leftJoin('feature_reports as report', (join) =>
          join.onRef('report.position', '>', 'cursor.position'),
        )
        .where('cursor.reader', '!=', 'play')
        .groupBy('cursor.reader')
        .orderBy('cursor.reader')
        .select((builder) => [
          'cursor.reader',
          builder.fn.count<number>('report.position').as('pending'),
          builder.fn.min<number | null>('report.saved_at_ms').as('oldest'),
        ]),
    );

  const observeBacklog = (now: () => number) => {
    const readMetrics: BatchObservableCallback = (result) => {
      try {
        const time = now();

        for (const row of readBacklog()) {
          const attributes = { feature: row.reader };
          const elapsed = row.oldest === null ? 0 : Math.max(0, time - row.oldest);

          result.observe(pending, row.pending, attributes);
          result.observe(age, elapsed, attributes);
        }
      } catch (error) {
        getLogger(['vers', 'features']).error('Cannot read report backlog', { error });
      }
    };

    meter.addBatchObservableCallback(readMetrics, [pending, age]);

    return () => {
      meter.removeBatchObservableCallback(readMetrics, [pending, age]);
    };
  };

  return { after, copy, register, poll, prune, readBacklog, observeBacklog };
}

function readCursor(reader: string) {
  return queries.selectFrom('feature_cursors').select('position').where('reader', '=', reader);
}

function readNextNumber(tx: Tx, from: Pick<Report, 'avatarID' | 'stream'>) {
  const [previous] = tx.all(
    queries
      .selectFrom('feature_numbers')
      .select('number')
      .where('stream', '=', from.stream)
      .where('avatar_id', '=', from.avatarID),
  );

  return (previous?.number ?? 0) + 1;
}

function writeReport(tx: Tx, report: Report, savedAtMs: number) {
  const number = report.number;
  const row = { stream: report.stream, avatar_id: report.avatarID, number };

  tx.all(
    queries
      .insertInto('feature_numbers')
      .values(row)
      .onConflict((conflict) => conflict.columns(['stream', 'avatar_id']).doUpdateSet({ number })),
  );

  tx.all(
    queries
      .insertInto('feature_reports')
      .values({ ...row, report: JSON.stringify(report), saved_at_ms: savedAtMs }),
  );
}

function writeCursor(tx: Tx, reader: string, position: number) {
  tx.all(queries.updateTable('feature_cursors').set({ position }).where('reader', '=', reader));
}
