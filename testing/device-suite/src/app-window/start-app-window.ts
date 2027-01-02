import { join } from 'node:path';
import settings from '@vers/desktop/window-settings';
import { receiveLines } from '../homes/receive-lines';

interface AppWindowParts {
  // the built page of the app
  readonly page: string;

  // the program and what follows it
  readonly command: ReadonlyArray<string>;
  readonly env: Readonly<Record<string, string | undefined>>;

  // takes each line that the program writes about a fault
  readonly recordFault: (line: string) => void;
}

interface WindowNow {
  page: Bun.ServerWebSocket | null;

  // null while the next one waits to start
  program: Bun.Subprocess<'pipe', 'pipe', 'pipe'> | null;

  // pending while the player has the app closed
  opening: Promise<void>;
  isStopped: boolean;
}

const RESTART_AFTER_MS = 1000;

// what the window itself puts on its page
const BRIDGE = `
const socket = new WebSocket('/lines');
const opened = new Promise((resolve) => socket.addEventListener('open', resolve));
let channel = null;

socket.addEventListener('message', (event) => {
  channel?.onMessage(event.data === 'ended' ? null : event.data.slice(1));
});

globalThis.__TAURI__ = {
  core: {
    Channel: class {
      constructor(onMessage) {
        this.onMessage = onMessage;
      }
    },
    invoke: async (command, input) => {
      await opened;

      if (command === 'connect') {
        channel = input.output;

        return;
      }

      const answer = await fetch('/send', { method: 'POST', body: input.line });
      const hasSent = await answer.json();

      if (!hasSent) {
        throw new Error('the program is not running');
      }
    },
  },
};
`;

// Stands in for the window's Rust side in a browser that Playwright drives: it gives the page, carries
// its lines, and starts the program again whenever it ends.
export function startAppWindow(parts: AppWindowParts) {
  const now: WindowNow = {
    page: null,
    program: null,
    opening: Promise.resolve(),
    isStopped: false,
  };

  const sendToPage = (line: string) => {
    now.page?.send(`>${line}`);
  };

  const keepProgram = async () => {
    while (!now.isStopped) {
      const child = Bun.spawn([...parts.command], {
        env: { ...process.env, ...parts.env },
        stdin: 'pipe',
        stdout: 'pipe',
        stderr: 'pipe',
      });

      now.program = child;

      await Promise.all([
        receiveLines(child.stdout, sendToPage),
        receiveLines(child.stderr, parts.recordFault),
      ]);

      const exitCode = await child.exited;

      now.program = null;
      now.page?.send('ended');

      await now.opening;

      if (exitCode !== 0) {
        await Bun.sleep(RESTART_AFTER_MS);
      }
    }
  };

  const keeping = keepProgram();

  // false while no program runs, as the window then refuses a line
  const sendLine = async (line: string) => {
    const input = now.program?.stdin;

    if (!input) {
      return false;
    }

    try {
      await input.write(`${line}\n`);
      await input.flush();

      return true;
    } catch {
      return false;
    }
  };

  // the window answers every address that is no file with its one page
  const readPage = async (path: string) => {
    const file = Bun.file(join(parts.page, path));

    const isFile = await file.exists();

    if (isFile) {
      return new Response(file);
    }

    const html = await Bun.file(join(parts.page, 'index.html')).text();

    return new Response(html.replace('<head>', '<head><script src="/bridge.js"></script>'), {
      headers: {
        'content-type': 'text/html',
        'content-security-policy': settings.app.security.csp,
      },
    });
  };

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request, self) => {
      const path = new URL(request.url).pathname;

      if (path === '/lines') {
        return self.upgrade(request) ? undefined : new Response(null, { status: 400 });
      }

      if (path === '/send') {
        const line = await request.text();
        const hasSent = await sendLine(line);

        return Response.json(hasSent);
      }

      if (path === '/bridge.js') {
        return new Response(BRIDGE, { headers: { 'content-type': 'text/javascript' } });
      }

      return readPage(path);
    },
    websocket: {
      open: (socket) => {
        now.page = socket;
      },

      // the page's own lines come as requests, which can be refused
      message: () => {},
      close: (socket) => {
        if (now.page === socket) {
          now.page = null;
        }
      },
    },
  });

  return {
    url: server.url,

    // as a crash does
    killProgram: async () => {
      const child = now.program;

      child?.kill('SIGKILL');

      await child?.exited;
    },

    // the program ends with its window, and the next one starts once the answer is called
    closeProgram: async () => {
      const opening = Promise.withResolvers<void>();
      const child = now.program;

      now.opening = opening.promise;

      await child?.stdin.end();

      await child?.exited;

      return opening.resolve;
    },
    stop: async () => {
      now.isStopped = true;
      now.opening = Promise.resolve();

      await now.program?.stdin.end();

      await keeping;

      await server.stop(true);
    },
  };
}
