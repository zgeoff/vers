import { buildGoldContent } from '@vers/rules/fixtures';
import type { Boot } from '@vers/service-http';
import { readSettings } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { isOneOf } from '@zgeoff/std';
import { match } from 'ts-pattern';
import { observeTransactions } from '../observe-transactions';
import { createFileRecorder } from './create-file-recorder';
import { openClockFile } from './open-clock-file';
import { parentMessage } from './types';
import type { ChildMessage } from './types';

const [service, clockPath = '', draws = ''] = process.argv.slice(2);
const services = ['features', 'game', 'keys', 'replay'] as const;

if (!isOneOf(service, services)) {
  throw new Error('Expected a service');
}

const parsed = readSettings(service, process.env);

if (parsed.kind === 'refused') {
  throw new Error(`${parsed.field} ${parsed.message}`);
}

const clock = openClockFile(clockPath, 'read');

const timers = new Map<number, () => void>();

let draw = 0;
let lastTimer = 0;
let savesLeft: number | null = null;
let recorder: ReturnType<typeof createFileRecorder> | undefined;

process.once('disconnect', () => process.exit(1));

process.on('message', (sent) => {
  match(parentMessage.parse(sent))
    .with({ kind: 'fire' }, (message) => {
      const fire = timers.get(message.id);

      timers.delete(message.id);
      fire?.();
    })
    .with({ kind: 'arm' }, (message) => {
      savesLeft = message.saves;
    })
    .exhaustive();

  // a turn later, the code that a timer started has asked for its next one
  setImmediate(() => {
    send({ kind: 'handled' });
  });
});

const boot: Boot = {
  hostname: '127.0.0.1',
  settings: { ...parsed.settings, port: 0 },
  startWatchdog: () => () => {},
  clock: {
    now: clock.now,
    schedule: (fire, delayMs) => {
      const id = ++lastTimer;

      timers.set(id, fire);

      send({ kind: 'timer', id, delayMs });

      return () => {
        timers.delete(id);

        send({ kind: 'cancel', id });
      };
    },
  },
  openEngine: (path) => {
    const engine = openBunEngine(path);

    recorder = service === 'game' ? createFileRecorder(engine) : undefined;

    return observeTransactions(engine, endTransaction, () => {});
  },
  beginStep: (step) => {
    if (step === 'loops') {
      recorder?.start();
    }
  },
  reportError: (error) => {
    send({ kind: 'fault', message: error instanceof Error ? error.message : String(error) });
  },
};

const listening = await match(service)
  .with('game', async () => {
    const game = await import('@vers/game');

    return game.main(boot, drawBytes, buildGoldContent(), { trial: [] });
  })
  .with('features', async () => {
    const features = await import('@vers/features');

    return features.main(boot);
  })
  .with('keys', async () => {
    const keys = await import('@vers/keys');

    return keys.main(boot);
  })
  .with('replay', async () => {
    const replay = await import('@vers/replay');

    return replay.main(boot);
  })
  .exhaustive();

send({ kind: 'ready', url: listening.url.origin });

function send(message: ChildMessage) {
  process.send?.(message);
}

// runs inside each transaction that changed something, just before its commit
function endTransaction() {
  recorder?.endCommit();

  if (savesLeft !== null && --savesLeft === 0) {
    process.kill(process.pid, 'SIGKILL');
  }

  return false;
}

// the same bytes for the same run, and others after each restart
function drawBytes(length: number): Uint8Array {
  return new Bun.CryptoHasher('sha256').update(`${draws}:${++draw}`).digest().subarray(0, length);
}
