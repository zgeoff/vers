import { getLogger } from '@logtape/logtape';
import { metrics } from '@opentelemetry/api';
import type { BatchObservableCallback } from '@opentelemetry/api';
import { unbuilt } from '@vers/caller';
import type { CallsToGame, ReportPage } from '@vers/play/contract';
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
  lentBy: z.null(),
});

const reportSchema = z
  .strictObject({
    stream: z.literal('play'),
    avatarID: z.string().min(1),
    number: z.int().positive(),
    playedAtMs: z.int().nonnegative(),
    worn: z.array(wornSchema).max(2),
    figures: z.array(figureSchema).min(1).max(200),
  })
  .refine(
    (report) =>
      report.figures.at(-1)?.name === 'play/xp' &&
      report.figures.slice(0, -1).every((figure) => figure.name !== 'play/xp'),
  );

export function createReportReader(
  file: SQLiteFile,
  retired: ReadonlyArray<string> = [],
  listed: ReadonlyArray<string> = [],
) {
  const removed = retired.filter((id) => id !== 'play' && !listed.includes(id));

  if (removed.length > 0) {
    file.run<undefined>((tx) => {
      tx.all(queries.deleteFrom('feature_cursors').where('reader', 'in', removed));
    });
  }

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
        const report = reportSchema.parse(value);
        const key = { stream: report.stream, avatar_id: report.avatarID };

        const [previous] = tx.all(
          queries
            .selectFrom('feature_numbers')
            .select('number')
            .where('stream', '=', key.stream)
            .where('avatar_id', '=', key.avatar_id),
        );

        if (report.number !== (previous?.number ?? 0) + 1) {
          throw new RangeError('Unexpected report number');
        }

        const row = { ...key, number: report.number };

        tx.all(
          queries
            .insertInto('feature_numbers')
            .values(row)
            .onConflict((conflict) =>
              conflict.columns(['stream', 'avatar_id']).doUpdateSet({ number: report.number }),
            ),
        );

        tx.all(
          queries.insertInto('feature_reports').values({
            ...row,
            report: JSON.stringify(report),
            saved_at_ms: savedAtMs,
          }),
        );
      }

      writeCursor(tx, 'play', page.last);
    });
  };

  const register = <Row, ID extends string>(
    feature: Pick<Feature<ID, Row, Record<string, never>>, 'id' | 'rowSchema' | 'onReport'>,
  ) => {
    const id = feature.id;
    const onReport = feature.onReport;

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
              .select(['position', 'report'])
              .where('position', '>', cursor.position)
              .orderBy('position')
              .limit(limit),
          );

          for (const row of rows) {
            const report = reportSchema.parse(JSON.parse(row.report));

            failed = true;

            const invoke: (...args: Parameters<NonNullable<typeof onReport>>) => unknown = onReport;

            const result = invoke(report, {
              rows: createAvatarRows(
                { read: tx.all, run: (work) => work(tx) },
                id,
                report.avatarID,
                feature.rowSchema,
              ),
              sendReport: unbuilt,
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

        return count === limit ? 0 : 1000;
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

      const remove = queries.deleteFrom('feature_reports');
      const query = first ? remove.where('position', '<=', first.position) : remove;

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

function writeCursor(tx: Tx, reader: string, position: number) {
  tx.all(queries.updateTable('feature_cursors').set({ position }).where('reader', '=', reader));
}
