import { createRouterClient } from '@orpc/server';
import { NoReplyError } from '@vers/caller';
import { createHoldsClient } from '@vers/game-http';
import { createLiveGame } from '@vers/scripts/create-live-game';
import { runContractCLI } from '@zgeoff/orpc-cli';
import { systemClock } from '@zgeoff/std';
import { cliConfig } from './cli-config';
import { createOperatorRouter } from './create-operator-router';

const liveGame = createLiveGame();

// opens the game at the first call, so the help needs none
async function openHolds() {
  const game = await liveGame.open();

  return createHoldsClient({
    from: 'operator',
    origin: new URL(game.url).origin,
    privateKey: game.operatorKey,
    clock: systemClock,
    send: (request, timeoutMs) => fetch(request, { signal: AbortSignal.timeout(timeoutMs) }),
    readTrace: () => {},
  });
}

process.exitCode = await runContractCLI({
  ...cliConfig,
  client: createRouterClient(createOperatorRouter(openHolds)),
  argv: process.argv.slice(2),
  version: '0',
  isConnectionError: (error) => error instanceof NoReplyError,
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
await liveGame.stop();
