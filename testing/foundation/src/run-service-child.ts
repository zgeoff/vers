import { existsSync, readFileSync } from 'node:fs';
import { readSettings } from '@vers/link-http';
import type { Settings } from '@vers/link-http';

const entries = {
  game: () => import('@vers/service-game'),
  features: () => import('@vers/service-features'),
  accounts: () => import('@vers/service-accounts'),
  keys: () => import('@vers/service-keys'),
  replay: () => import('@vers/service-replay'),
} satisfies Record<Settings['service'], unknown>;

const service = Object.keys(entries).find(
  (name): name is Settings['service'] => name === process.argv[2],
);

if (!service || !process.send) {
  throw new Error('Expected a service and a parent');
}

if (
  service === 'replay' &&
  (process.env['LOOT_ROOT'] !== undefined || process.env['SIGNING_KEY'] !== undefined)
) {
  throw new Error('Replay received private settings');
}

const parsed = readSettings(service, process.env);

if (parsed.kind === 'refused') {
  throw new Error(parsed.field);
}

const stopped = Promise.withResolvers<void>();

process.once('disconnect', () => process.exit(1));

process.once('SIGTERM', () => {
  stopped.resolve();
});

const entry = await entries[service]();

let draw = 0;

function drawBytes(length: number) {
  if (length > 32 || process.argv[3] === undefined || process.argv[3] === '') {
    throw new Error('Expected a fixture generation and at most 32 bytes');
  }

  return new Bun.CryptoHasher('sha256')
    .update(`fixture:${process.argv[3]}:${++draw}`)
    .digest()
    .subarray(0, length);
}

const random = service === 'game' ? drawBytes : undefined;

const running = await entry.main(
  {
    hostname: '127.0.0.1',
    clock: {
      now: () =>
        existsSync('example-time') ? Number(readFileSync('example-time', 'utf8')) : Date.now(),
    },
    settings: parsed.settings,
  },
  random,
);

process.send(running.url.port);

await Promise.race([running.replaced, stopped.promise]);
await running.stop();

process.exit(0);
