import { openLink } from '@vers/caller';
import { createFeatureRouter } from './create-feature-router';
import { createReportReader } from './create-report-reader';
import { createDueRunner } from './due/create-due-runner';
import type { DueHandler } from './due/types';
import { dueHandlers, reportSubscriptions } from './list-feature';
import { clearRemovedFeatures } from './registration/clear-removed-features';
import { createHoldReleaser } from './registration/create-hold-releaser';
import { removals as listedRemovals } from './registration/removals.generated';
import { startLoop } from './reports/start-loop';
import type { FeatureCalls, FeaturesParts } from './types';

export async function startFeatures(parts: FeaturesParts) {
  const removals = parts.removals ?? listedRemovals;

  clearRemovedFeatures(parts.file, removals);

  const reader = createReportReader(parts.file, parts.askEveryMs);
  const consumers: Array<{ readonly name: string; readonly next: () => number }> = [];

  const handlers = new Map<string, DueHandler>();

  const router = createFeatureRouter(parts, (instance, id) => {
    const subscribe = reportSubscriptions.get(instance);
    const onDue = dueHandlers.get(instance);

    if (subscribe) {
      consumers.push({ name: id, next: subscribe(reader) });
    }

    if (onDue) {
      handlers.set(id, onDue);
    }
  });

  const releaser = createHoldReleaser({
    file: parts.file,
    clock: parts.clock,
    openLedger: parts.game.openLedger,
    removals,
    names: new Set(parts.features.map((feature) => feature.id)),
  });

  const calls: FeatureCalls = {
    call: (player, sent) =>
      releaser.isWaiting(sent.feature)
        ? Promise.resolve({ kind: 'unknown' })
        : router.call(player, sent),
  };

  const running = await openLink(parts.link, calls, parts.file);

  const runDueRows = createDueRunner({
    file: parts.file,
    clock: parts.clock,
    handlers,
    isWaiting: releaser.isWaiting,
  });

  const stopMetrics = reader.observeBacklog(parts.clock.now);
  const reportError = parts.reportError;

  const loops = [
    startLoop({
      name: 'play',
      next: async () => {
        const delay = await reader.poll(parts.game.readReports, parts.clock.now);

        reader.prune();

        return delay;
      },
      reportError,
    }),
    ...consumers.map((consumer) =>
      startLoop({
        name: consumer.name,
        next: () => (releaser.isWaiting(consumer.name) ? 1000 : consumer.next()),
        reportError,
      }),
    ),
    ...(Object.keys(removals).length > 0
      ? [startLoop({ name: 'removed-holds', next: releaser.next, reportError })]
      : []),
    ...(handlers.size > 0 ? [startLoop({ name: 'due-rows', next: runDueRows, reportError })] : []),
  ];

  return {
    ...running,
    async stop() {
      stopMetrics();

      await Promise.all(loops.map((stop) => stop()));
      await running.stop();
    },
  };
}
