import { metrics } from '@opentelemetry/api';
import type { ObservableResult } from '@opentelemetry/api';
import { isRecord } from '@zgeoff/std';
import type { Settings } from './types';

export function startUpMetric(settings: Pick<Settings, 'service' | 'urls'>): () => void {
  const replayURL = settings.urls['REPLAY_URL'];

  const up = metrics
    .getMeter('@vers/service-http')
    .createObservableGauge('vers.service.up', { description: '1 while a service is up, or 0' });

  const observe = async (result: ObservableResult) => {
    result.observe(1, { service: settings.service });

    // the replay service sends nothing out, so the one service that calls it speaks for it
    if (replayURL !== undefined) {
      const isUp = await probeReplay(replayURL);

      result.observe(Number(isUp), { service: 'replay' });
    }
  };

  up.addCallback(observe);

  return () => {
    up.removeCallback(observe);
  };
}

async function probeReplay(url: string): Promise<boolean> {
  try {
    const reply = await fetch(new URL('/health', url), {
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    });

    const health: unknown = await reply.json();

    return reply.ok && isRecord(health) && health['service'] === 'replay';
  } catch {
    return false;
  }
}
