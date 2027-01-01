import { getLogger } from '@logtape/logtape';
import { readSettings } from './settings/read-settings';
import { startUpMetric } from './start-up-metric';
import type { Boot, Listening, ReportError, Settings, StartTelemetry } from './types';

export async function runService(
  service: Settings['service'],
  start: (boot: Boot) => Promise<Listening>,
  startTelemetry: StartTelemetry,
  reportError?: ReportError,
) {
  const result = readSettings(service, process.env);

  if (result.kind === 'refused') {
    console.error('settings', result.field, result.message);

    process.exitCode = 1;

    return;
  }

  const logger = getLogger(['vers', service]);
  let step = 'telemetry';
  const cleanup: Array<() => Promise<void> | void> = [];

  const stop = async (code: number) => {
    const deadline = setTimeout(() => process.exit(1), 10_000);

    for (const dispose of cleanup.toReversed()) {
      try {
        await dispose();
      } catch (error) {
        logger.error('A part failed to stop', { error });

        code = 1;
      }
    }

    deadline.unref();

    process.exitCode = code;

    // work that a stop gave up on, such as a call with no reply, can hold the process open
    setTimeout(() => process.exit(code), 500).unref();
  };

  const signal = Promise.withResolvers<void>();

  const stopping = new AbortController();

  const handleStop = () => {
    stopping.abort();
    signal.resolve();
  };

  // a first start waits for the replay service, and a stop can come before it's done
  process.once('SIGINT', handleStop);
  process.once('SIGTERM', handleStop);

  try {
    await startTelemetry(service, (dispose) => {
      cleanup.push(dispose);
    });

    step = 'start';

    const running = await start({
      settings: result.settings,
      clock: { now: Date.now },
      beginStep: (name) => {
        step = name;
      },
      reportError,
      stopping: stopping.signal,
    });

    cleanup.push(running.stop, startUpMetric(result.settings));

    logger.info(`${service} listening on port ${running.url.port}`, {
      release: result.settings.release,
    });

    await Promise.race([signal.promise, running.replaced]);

    stopping.abort();

    await stop(0);
  } catch (error) {
    // no logger has a sink until telemetry has started
    if (step === 'telemetry') {
      console.error(service, step, error);
    } else {
      logger.error('The service failed', { step, error });
    }

    await stop(1);
  }
}
