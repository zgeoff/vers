import { metrics } from '@opentelemetry/api';
import type { ObservableResult } from '@opentelemetry/api';
import { toSettledResult } from '@zgeoff/std';
import type { ServerFile } from '../types';
import { readSyncedAt } from './read-synced-at';

export function startCopyMetrics(file: Pick<ServerFile, 'clock' | 'path' | 'shape'>): () => void {
  // the start stands in until the first copy
  let copiedAtMs = file.clock.now();

  const age = metrics
    .getMeter('@vers/file-copies-litestream')
    .createObservableGauge('vers.files.copy_age', {
      description: "Time since a server's file last matched its copy off the machine",
      unit: 'ms',
    });

  const observe = async (result: ObservableResult) => {
    const read = await toSettledResult(readSyncedAt(file));

    if (read.status === 'rejected') {
      console.error('copy age', read.reason);
    } else {
      copiedAtMs = read.value ?? copiedAtMs;
    }

    result.observe(file.clock.now() - copiedAtMs, { file: file.shape.name });
  };

  age.addCallback(observe);

  return () => {
    age.removeCallback(observe);
  };
}
