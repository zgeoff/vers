import { createSavedKeys } from '@vers/keys-saved';
import { createPageLink, randomBytes, systemClock } from '@vers/link-worker';
import { startGame } from '@vers/play';
import { trustingReplay } from '@vers/replay-trusting';
import { yesSigner } from '@vers/signer-yes';
import { faucets } from './faucets.generated';
import { startFile } from './start-file';

declare const __REVISION__: string;
const ready = Promise.withResolvers<MessageEvent<{ accountID: string }>>();

globalThis.addEventListener(
  'message',
  (event: MessageEvent<{ accountID: string }>) => {
    ready.resolve(event);
  },
  { once: true },
);

const message = await ready.promise;

await startWorker(message);

async function startWorker(event: MessageEvent<{ accountID: string }>) {
  const [port] = event.ports;

  if (!port) {
    throw new Error('Missing page port');
  }

  const file = await startFile('game');

  const link = createPageLink(port, 'game', event.data.accountID, __REVISION__);
  const keys = createSavedKeys(randomBytes(32));

  await startGame({
    link,
    file,
    keys,
    signer: yesSigner,
    replay: trustingReplay,
    random: randomBytes,
    limits: faucets,
    dayLimitMs: null,
    clock: systemClock,
  });
}
