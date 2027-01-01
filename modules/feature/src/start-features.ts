import { openLink, unbuilt } from '@vers/caller';
import { createFeatureRouter } from './create-feature-router';
import { createReportReader } from './create-report-reader';
import { reportSubscriptions } from './list-feature';
import { clearRemovedFeatures } from './registration/clear-removed-features';
import { removals } from './registration/removals.generated';
import { startLoop } from './reports/start-loop';
import type { FeatureCalls, FeaturesParts } from './types';

export async function startFeatures(parts: FeaturesParts) {
  clearRemovedFeatures(parts.file, removals);

  if (parts.game.readReports === unbuilt) {
    let router: FeatureCalls | undefined;

    const calls: FeatureCalls = {
      call(player, sent) {
        return Promise.try(() => {
          router ??= createFeatureRouter(parts);

          return router.call(player, sent);
        });
      },
    };

    return openLink(parts.link, calls, parts.file);
  }

  const reader = createReportReader(parts.file);
  const consumers: Array<{ readonly name: string; readonly next: () => number }> = [];

  const calls = createFeatureRouter(parts, (instance, id) => {
    const subscribe = reportSubscriptions.get(instance);

    if (subscribe) {
      consumers.push({ name: id, next: subscribe(reader) });
    }
  });

  const running = await openLink(parts.link, calls, parts.file);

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
    ...consumers.map((consumer) => startLoop({ ...consumer, reportError })),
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
