import { isRecord } from '@zgeoff/std';
import { bindToParent } from '../utils/bind-to-parent';

const MOST_TRIES = 30;

// Opens the game's port on this machine. The game has no public address, and a CI runner is outside
// its private network.
export async function startGameProxy() {
  const port = pickFreePort();

  const proxy = Bun.spawn(['flyctl', 'proxy', `${port}:3000`, '--app', 'vers-service-game'], {
    env: process.env,

    // the program that asked prints its answer on stdout
    stdout: 2,
    stderr: 'inherit',
  });

  bindToParent(proxy);

  const url = `http://localhost:${port}`;
  const isOpen = () => proxy.exitCode === null && proxy.signalCode === null;

  for (let attempt = 0; attempt < MOST_TRIES && isOpen(); attempt++) {
    const healthy = await probeHealth(url);

    if (healthy && isOpen()) {
      return {
        url,
        isOpen,
        stop: () => {
          proxy.kill();
        },
      };
    }

    await Bun.sleep(1000);
  }

  proxy.kill();

  return null;
}

// two programs can reach the game at the same time, each through its own port
function pickFreePort() {
  const listener = Bun.listen({ hostname: 'localhost', port: 0, socket: { data: () => {} } });
  const port = listener.port;

  listener.stop(true);

  return port;
}

async function probeHealth(url: string) {
  try {
    const reply = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(2000),
      proxy: false,
    });

    const health: unknown = await reply.json();

    return reply.ok && isRecord(health) && health['service'] === 'game';
  } catch {
    return false;
  }
}
