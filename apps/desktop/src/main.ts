import { createServers } from '@vers/device-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { systemClock } from '@zgeoff/std';
import { importRules } from './import-rules';
import { startProgram } from './start-program';

// the window starts this program with the save's folder, and reads its output as messages
const [folder] = process.argv.slice(2);

if (folder === undefined) {
  throw new Error("Pass the save's folder as the first argument");
}

// nobody can sign in here yet, so the device waits
const session = { readSession: () => Promise.resolve(null) };

const servers = createServers({
  origin: 'https://versidle.com',
  clock: systemClock,
  statNames,
  session,
  send: fetch,
  sendWithSession: fetch,
});

await startProgram({
  ...servers,
  folder,
  importRules,
  session,
  clock: systemClock,
  openEngine: openBunEngine,
  input: console,
  writeLine: (line) => {
    process.stdout.write(`${line}\n`);
  },
  app: { requestUpdate: () => {} },
  faults: {
    recordFault: (fault) => {
      process.stderr.write(`${fault.kind}\n`);
    },
  },
});

// a call that is still open would keep the program alive after its window
process.exit(0);
