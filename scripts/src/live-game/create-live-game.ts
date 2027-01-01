import { NoReplyError } from '@vers/caller';
import { startGameProxy } from './start-game-proxy';

export interface ReachedGame {
  readonly url: string;

  // the private key that signs each call as the operator, which no message or program may see
  readonly operatorKey: string;

  readonly send: (request: Request, timeoutMs: number) => Promise<Response>;
}

type Proxy = NonNullable<Awaited<ReturnType<typeof startGameProxy>>>;

type OpenGame = ReachedGame & Pick<Proxy, 'isOpen' | 'stop'>;

// Opens the live game at the first call that needs it, and again when its proxy has ended. Each
// program that reaches the game stops it, because an open proxy keeps the program running.
export function createLiveGame() {
  let opening: Promise<OpenGame> | undefined;

  const open = async (): Promise<ReachedGame> => {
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
    ...proxy,
    operatorKey,

    // the address is on this machine, and a web proxy from the environment would see the token
    send: (request, timeoutMs) =>
      fetch(request, { signal: AbortSignal.timeout(timeoutMs), proxy: false }),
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
