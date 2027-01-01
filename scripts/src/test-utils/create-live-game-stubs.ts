import { createStubBin } from '@zgeoff/testing/bin';

interface StubbedGame {
  readonly url: string;
  readonly operatorKey: string;
}

// Writes an `op` that hands out the game's key and a `flyctl` whose proxy leads to the game, for a
// test to put on PATH. The program under test then opens that game as it would the live one. A request
// for /end-proxy ends the proxy, as a lost connection does.
export function createLiveGameStubs(directory: string, game: StubbedGame) {
  const op = createStubBin(directory, 'op', {
    answers: [
      {
        args: ['document', 'get', 'game-operator-key', '--vault', 'vers'],
        stdout: game.operatorKey,
      },
    ],
  });

  const flyctl = createStubBin(directory, 'flyctl', {
    script: `#!${process.execPath}
      const port = Number(process.argv[3].split(':')[0]);

      console.log('Proxying localhost:' + port);

      Bun.serve({
        hostname: '127.0.0.1',
        port,
        fetch: (request) => {
          const url = new URL(request.url);

          if (url.pathname === '/end-proxy') {
            process.exit(1);
          }

          return fetch(new Request(new URL(url.pathname + url.search, ${JSON.stringify(game.url)}), request), { proxy: false });
        },
      });
    `,
  });

  return { op, flyctl };
}
