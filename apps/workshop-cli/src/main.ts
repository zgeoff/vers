import { createRouterClient } from '@orpc/server';
import { runContractCLI } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config';
import { startApp } from './start-app';

const workshop = await startApp(process.env['WORKSHOP_FOLDER']);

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

// an open proxy to the live game would keep this program running
await workshop.stop();
