import { openLink, unbuilt } from '@vers/caller';
import { createFeatureRouter } from './create-feature-router';
import { createReportReader } from './create-report-reader';
import { reportSubscriptions } from './list-feature';
import { retired } from './registration/retired.generated';
import type { FeatureCalls, FeaturesParts } from './types';

export async function startFeatures(parts: FeaturesParts) {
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

  const reader = createReportReader(
    parts.file,
    retired,
    parts.features.map((feature) => feature.id),
  );

  const consumers: Array<() => number> = [];

  const calls = createFeatureRouter(parts, (instance) => {
    const subscribe = reportSubscriptions.get(instance);

    if (subscribe) {
      consumers.push(subscribe(reader));
    }
  });

  const running = await openLink(parts.link, calls, parts.file);

  const stopMetrics = reader.observeBacklog(parts.clock.now);

  const loops = [
    startLoop(async () => {
      const delay = await reader.poll(parts.game.readReports, parts.clock.now);

      reader.prune();

      return delay;
    }),
    ...consumers.map((consumer) => startLoop(consumer)),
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

function startLoop(next: () => number | Promise<number>) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void> | undefined;

  const run = async () => {
    let delay = 1000;

    try {
      delay = await next();
    } catch (error) {
      console.error('Report reader failed', error);
    }

    if (!stopped) {
      timer = setTimeout(start, delay);
    }
  };

  const start = () => {
    active = run();
  };

  start();

  return async () => {
    stopped = true;

    clearTimeout(timer);

    await active;
  };
}
