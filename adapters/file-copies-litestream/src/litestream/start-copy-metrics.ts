import { metrics } from '@opentelemetry/api';
import type { ObservableResult } from '@opentelemetry/api';
import type { ServerFile } from '../types';
import { readSyncedAt } from './read-synced-at';

export function startCopyMetrics(file: ServerFile): () => void {
  const startedAtMs = file.clock.now();

  const age = metrics
    .getMeter('@vers/file-copies-litestream')
    .createObservableGauge('vers.files.copy_age', {
      description: "Time since a server's file last matched its copy off the machine",
      unit: 'ms',
    });

  const observe = async (result: ObservableResult) => {
    try {
      const syncedAtMs = await readSyncedAt(file);

      result.observe(file.clock.now() - (syncedAtMs ?? startedAtMs), { file: file.shape.name });
    } catch (error) {
      console.error('copy age', error);
    }
  };

  age.addCallback(observe);

  return () => {
    age.removeCallback(observe);
  };
}
