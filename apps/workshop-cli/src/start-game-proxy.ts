import { bindToParent } from '@vers/scripts/bind-to-parent';
import { isRecord } from '@zgeoff/std';

const PORT = 18_080;
const MOST_TRIES = 30;

// Opens the game's port on this machine. The game has no public address, and a CI runner is outside
// its private network.
export async function startGameProxy() {
  const proxy = Bun.spawn(['flyctl', 'proxy', `${PORT}:3000`, '--app', 'vers-service-game'], {
    env: process.env,
    stdout: 'inherit',
    stderr: 'inherit',
  });

  bindToParent(proxy);

  const url = `http://localhost:${PORT}`;

  for (let attempt = 0; attempt < MOST_TRIES && proxy.exitCode === null; attempt++) {
    const healthy = await probeHealth(url);

    if (healthy) {
      return {
        url,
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

async function probeHealth(url: string) {
  try {
    const reply = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
    const health: unknown = await reply.json();

    return reply.ok && isRecord(health) && health['service'] === 'game';
  } catch {
    return false;
  }
}
