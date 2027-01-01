import { configureSync, getJsonLinesFormatter } from '@logtape/logtape';
import { runService } from '../run-service';

// A service that writes its log lines to stdout. Its telemetry or its start fails when the first
// argument says so, and its stop always fails.
await runService('replay', startLoggedService, startLogging);

function startLoggedService() {
  if (process.argv[2] === 'start-fails') {
    return Promise.reject(new Error('no start'));
  }

  const held = setInterval(() => {}, 60_000);

  return Promise.resolve({
    url: new URL('http://127.0.0.1:8888'),
    replaced: new Promise<never>(() => {}),
    stop: () => {
      clearInterval(held);

      return Promise.reject(new Error('no stop'));
    },
  });
}

function startLogging() {
  const format = getJsonLinesFormatter();

  configureSync({
    loggers: [
      { category: [], lowestLevel: 'info', sinks: ['stdout'] },
      { category: ['logtape', 'meta'], lowestLevel: 'warning' },
    ],
    sinks: {
      stdout: (record) => {
        process.stdout.write(format(record));
      },
    },
  });

  return process.argv[2] === 'telemetry-fails'
    ? Promise.reject(new Error('no telemetry'))
    : Promise.resolve();
}
