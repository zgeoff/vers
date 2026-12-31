import { createClientOptions } from '../create-client-options';
import { runService } from '../run-service';
import type { Boot } from '../types';

// A game whose start waits for the replay service, as its first one does.
await runService('game', startWaitingGame, () => Promise.resolve());

async function startWaitingGame(boot: Boot) {
  const url = new URL(boot.settings.urls['REPLAY_URL'] ?? '');

  try {
    await createClientOptions(boot, 'replay').send(new Request(url.href), 35_000);
  } catch {
    process.stdout.write('no reply');
  }

  const running = Promise.withResolvers<never>();

  return {
    url,
    replaced: running.promise,
    stop: () => {
      process.stdout.write(', stopped');

      return Promise.resolve();
    },
  };
}
