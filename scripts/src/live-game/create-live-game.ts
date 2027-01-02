import { NoReplyError } from '@vers/caller';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { systemClock } from '@zgeoff/std';
import { sendToGame } from './send-to-game';
import { startGameProxy } from './start-game-proxy';

type Proxy = NonNullable<Awaited<ReturnType<typeof startGameProxy>>>;

type OpenGame = ServiceClientOptions & Pick<Proxy, 'isOpen' | 'stop'>;

// Opens the live game at the first call that needs it, and again when its proxy has ended. It hands
// over what a client of the game needs to call it as the operator. Each program that reaches the
// game stops it, because an open proxy keeps the program running.
export function createLiveGame() {
  let opening: Promise<OpenGame> | undefined;

  const open = async (): Promise<ServiceClientOptions> => {
    const current = opening ?? openGame();

    opening = current;

    try {
      const game = await current;

      if (game.isOpen()) {
        return game;
      }
    } catch (error) {
      forget(current);
      throw error;
    }

    forget(current);

    return open();
  };

  // another call may have opened the game again by now
  const forget = (ended: Promise<OpenGame>) => {
    if (opening === ended) {
      opening = undefined;
    }
  };

  return {
    open,
    stop: async () => {
      const last = opening;

      opening = undefined;

      const [game] = await Promise.allSettled([last]);

      if (game.status === 'fulfilled') {
        game.value?.stop();
      }
    },
  };
}

async function openGame(): Promise<OpenGame> {
  for (const program of ['op', 'flyctl']) {
    // without a PATH, Bun.which looks on the one that Bun started with, not the live one
    if (Bun.which(program, { PATH: process.env['PATH'] ?? '' }) === null) {
      throw new NoReplyError(`The live game opens through ${program}. Install it, then try again.`);
    }
  }

  const operatorKey = await readOperatorKey();
  const proxy = await startGameProxy();

  if (!proxy) {
    throw new NoReplyError(
      'The live game answered no health call. Run fly auth login if flyctl is signed out.',
    );
  }

  return {
    from: 'operator',
    origin: new URL(proxy.url).origin,

    // signs each call as the operator, so no message or program may see it
    privateKey: operatorKey,
    clock: systemClock,
    send: sendToGame,
    readTrace: () => {},
    isOpen: proxy.isOpen,
    stop: proxy.stop,
  };
}

async function readOperatorKey() {
  const vault = Bun.spawn(['op', 'document', 'get', 'game-operator-key', '--vault', 'vers'], {
    env: process.env,
    stdout: 'pipe',
    stderr: 'inherit',
  });

  const [operatorKey, code] = await Promise.all([new Response(vault.stdout).text(), vault.exited]);

  if (code !== 0 || operatorKey === '') {
    throw new NoReplyError(
      'The vault gave no key for the live game. Sign in with op, then run this again.',
    );
  }

  return operatorKey;
}
