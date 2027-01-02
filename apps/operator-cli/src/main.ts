import { createRouterClient } from '@orpc/server';
import { NoReplyError } from '@vers/caller';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { createFightsClient, createHoldsClient } from '@vers/game-http';
import { createLiveGame } from '@vers/scripts/create-live-game';
import { runContractCLI } from '@zgeoff/orpc-cli';
import { systemClock } from '@zgeoff/std';
import { cliConfig } from './cli-config';
import { createOperatorRouter } from './create-operator-router';

const liveGame = createLiveGame();

// opens the game at the first call, so the help needs none
async function openGame() {
  const game = await liveGame.open();

  const options: ServiceClientOptions = {
    from: 'operator',
    origin: new URL(game.url).origin,
    privateKey: game.operatorKey,
    clock: systemClock,
    send: game.send,
    readTrace: () => {},
  };

  return { fights: createFightsClient(options), holds: createHoldsClient(options) };
}

process.exitCode = await runContractCLI({
  ...cliConfig,
  client: createRouterClient(createOperatorRouter(openGame)),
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
