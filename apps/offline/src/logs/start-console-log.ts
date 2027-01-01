import { configureSync, getConsoleSink } from '@logtape/logtape';

// Nothing leaves this computer, so each worker's log goes to the browser's own console.
export function startConsoleLog() {
  configureSync({
    loggers: [{ category: [], lowestLevel: 'warning', sinks: ['console'] }],
    sinks: {
      // the sink's own format leaves the properties out, and a failure's error is one of them
      console: getConsoleSink({
        formatter: (record) => [String(record.rawMessage), record.properties],
      }),
    },
  });
}
