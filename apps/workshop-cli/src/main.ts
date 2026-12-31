import { createRouterClient } from '@orpc/server';
import { runContractCLI } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config';
import { readLiveGame } from './read-live-game';
import { startWorkshop } from './start-workshop';

const workshop = await startWorkshop({
  folder: process.env['WORKSHOP_FOLDER'],
  liveGame: readLiveGame(process.env),
});

const code = workshop.code;

process.exitCode = await runContractCLI({
  ...cliConfig,
  client: createRouterClient(workshop.router),
  argv: process.argv.slice(2),
  version: code.commit ?? code.rulesHash,
  io: {
    readTextFile: (path) => (path === '-' ? Bun.stdin.text() : Bun.file(path).text()),
    writeStdout: (text) => {
      process.stdout.write(text);
    },
    writeStderr: (text) => {
      process.stderr.write(text);
    },
  },
});
