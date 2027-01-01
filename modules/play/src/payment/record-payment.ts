import { getLogger } from '@logtape/logtape';
import { metrics } from '@opentelemetry/api';
import type { BatchObservableResult } from '@opentelemetry/api';
import { play } from '../storage/play';
import type { GameParts } from '../types';
import type { Wait } from './types';

export function recordPayment(version: number) {
  metrics
    .getMeter('@vers/play')
    .createCounter('vers.play.holds', {
      description: 'Avatars placed on hold after replay',
      unit: '{hold}',
    })
    .add(1, { rules_version: version });
}

export function recordRetry(reason: Wait) {
  metrics
    .getMeter('@vers/play')
    .createCounter('vers.play.retries', {
      description: 'Scheduled admission and payment retries',
      unit: '{retry}',
    })
    .add(1, { reason });
}

export function startPaymentMetrics(
  file: Pick<GameParts['file'], 'read'>,
  clock: Pick<GameParts['clock'], 'now'>,
) {
  const meter = metrics.getMeter('@vers/play');

  const pending = meter.createObservableGauge('vers.play.unsettled', {
    description: 'Entries still awaiting settlement',
    unit: '{entry}',
  });

  const age = meter.createObservableGauge('vers.play.oldest_age', {
    description: 'Age of oldest unsettled entry',
    unit: 'ms',
  });

  const held = meter.createObservableGauge('vers.play.held_avatars', {
    description: 'Active avatars on hold',
    unit: '{avatar}',
  });

  const instruments = [pending, age, held];

  const query = play
    .selectFrom('play_entries')
    .where('settled_at_ms', 'is', null)
    .where('void_at_ms', 'is', null)
    .select((builder) => [
      builder.fn.count<number>('id').as('pending'),
      builder.fn.min<number | null>('landed_at_ms').as('oldest'),
      builder
        .selectFrom('play_avatars')
        .where('deleted_at_ms', 'is', null)
        .where('held_at_ms', 'is not', null)
        .select((avatar) => avatar.fn.count<number>('id').as('total'))
        .as('held'),
    ]);

  const observe = (result: BatchObservableResult) => {
    try {
      const [row] = file.read(query);

      if (row) {
        result.observe(pending, row.pending);

        const oldestMs = row.oldest === null ? 0 : Math.max(0, clock.now() - row.oldest);

        result.observe(age, oldestMs);
        result.observe(held, row.held ?? 0);
      }
    } catch (error) {
      getLogger(['vers', 'game']).error('Failed to observe payment backlog', { error });
    }
  };

  meter.addBatchObservableCallback(observe, instruments);

  return () => {
    meter.removeBatchObservableCallback(observe, instruments);
  };
}
